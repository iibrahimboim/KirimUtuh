-- ============================================================================
-- KirimUtuh Core Atomic Engine (PL/pgSQL Stored Procedures / RPCs)
-- Covers:
--   1. 6-Digit Transaction PIN Guard with Brute-Force Lockout & Audit Logging
--   2. Smart Purpose Auto-Split Rule Management (100% Sum Enforcement)
--   3. Deadlock-Free Escrow Locking + FIFO Price-Time Priority P2P Matching
--      (Market & Limit Swap, Full & Partial Fill) + Simultaneous Auto-Split
--   4. Atomic Order Cancellation & Escrow Refund
--   5. Virtual Multi-Currency Wallet Simulation Deposit
--   6. Ledger & Escrow Mathematical Invariant Verification (Admin Health Check)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Actor Resolution Helper (Enforces JWT auth.uid(), allows service_role)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_actor_user_id(
  p_actor_user_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_uid UUID := auth.uid();
  v_jwt_role TEXT := COALESCE(auth.role(), current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF v_jwt_uid IS NOT NULL THEN
    IF p_actor_user_id IS NOT NULL AND p_actor_user_id <> v_jwt_uid THEN
      RAISE EXCEPTION 'UNAUTHORIZED_ACTOR: Cannot act on behalf of another user.';
    END IF;
    RETURN v_jwt_uid;
  END IF;

  IF (v_jwt_role = 'service_role' OR session_user IN ('postgres', 'supabase_admin'))
     AND p_actor_user_id IS NOT NULL THEN
    RETURN p_actor_user_id;
  END IF;

  RAISE EXCEPTION 'UNAUTHENTICATED: Valid user session required.';
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Internal PIN Verification Helper (Commits lockout state without rollback)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._verify_pin_state(
  p_user_id UUID,
  p_pin TEXT,
  p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v_pin_hash TEXT;
  v_attempts INT;
  v_lock_until TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_user
  FROM public.users
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'USER_NOT_FOUND',
      'message', 'Profil pengguna tidak ditemukan.'
    );
  END IF;

  IF NOT v_user.has_pin THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'PIN_NOT_SET',
      'message', 'PIN Transaksi 6 digit belum diatur.'
    );
  END IF;

  IF v_user.pin_locked_until IS NOT NULL AND v_user.pin_locked_until > now() THEN
    INSERT INTO public.security_audit_logs (user_id, event_type, severity, details)
    VALUES (
      p_user_id,
      'PIN_BLOCKED_ATTEMPT',
      'WARN',
      jsonb_build_object('action', p_action, 'locked_until', v_user.pin_locked_until)
    );

    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'PIN_LOCKED',
      'message', 'PIN terkunci sementara karena batas salah percobaan terlampaui.',
      'locked_until', v_user.pin_locked_until
    );
  END IF;

  SELECT pin_hash INTO v_pin_hash
  FROM public.user_pin_secrets
  WHERE user_id = p_user_id;

  IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$' OR v_pin_hash IS NULL OR extensions.crypt(p_pin, v_pin_hash) <> v_pin_hash THEN
    v_attempts := v_user.failed_pin_attempts + 1;
    IF v_attempts >= 5 THEN
      v_lock_until := now() + interval '15 minutes';
    ELSE
      v_lock_until := NULL;
    END IF;

    UPDATE public.users
    SET failed_pin_attempts = v_attempts,
        pin_locked_until = v_lock_until
    WHERE id = p_user_id;

    INSERT INTO public.security_audit_logs (user_id, event_type, severity, details)
    VALUES (
      p_user_id,
      CASE WHEN v_attempts >= 5 THEN 'PIN_LOCKOUT_TRIGGERED' ELSE 'PIN_VERIFY_FAILED' END,
      CASE WHEN v_attempts >= 5 THEN 'CRITICAL' ELSE 'WARN' END,
      jsonb_build_object(
        'action', p_action,
        'failed_attempts', v_attempts,
        'locked_until', v_lock_until
      )
    );

    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', CASE WHEN v_attempts >= 5 THEN 'PIN_LOCKED' ELSE 'INVALID_PIN' END,
      'message', CASE
        WHEN v_attempts >= 5 THEN 'PIN salah 5 kali. Akun transaksi dikunci selama 15 menit.'
        ELSE 'PIN Keamanan tidak sesuai.'
      END,
      'remaining_attempts', GREATEST(0, 5 - v_attempts),
      'locked_until', v_lock_until
    );
  END IF;

  -- Valid PIN: reset failure counter if needed
  IF v_user.failed_pin_attempts > 0 OR v_user.pin_locked_until IS NOT NULL THEN
    UPDATE public.users
    SET failed_pin_attempts = 0,
        pin_locked_until = NULL
    WHERE id = p_user_id;
  END IF;

  INSERT INTO public.security_audit_logs (user_id, event_type, severity, details)
  VALUES (
    p_user_id,
    'PIN_VERIFIED',
    'INFO',
    jsonb_build_object('action', p_action)
  );

  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. RPC: Set or Change 6-Digit Transaction PIN
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_transaction_pin(
  p_new_pin TEXT,
  p_current_pin TEXT DEFAULT NULL,
  p_actor_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id UUID;
  v_has_pin BOOLEAN;
  v_pin_check JSONB;
BEGIN
  v_user_id := public.resolve_actor_user_id(p_actor_user_id);

  IF p_new_pin IS NULL OR p_new_pin !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INVALID_PIN_FORMAT',
      'message', 'PIN baru wajib terdiri dari tepat 6 digit angka.'
    );
  END IF;

  SELECT has_pin INTO v_has_pin
  FROM public.users
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'USER_NOT_FOUND',
      'message', 'Pengguna tidak ditemukan.'
    );
  END IF;

  IF v_has_pin THEN
    v_pin_check := public._verify_pin_state(v_user_id, p_current_pin, 'CHANGE_PIN');
    IF NOT (v_pin_check->>'ok')::BOOLEAN THEN
      RETURN v_pin_check;
    END IF;
  END IF;

  INSERT INTO public.user_pin_secrets (user_id, pin_hash)
  VALUES (v_user_id, extensions.crypt(p_new_pin, extensions.gen_salt('bf', 10)))
  ON CONFLICT (user_id) DO UPDATE
    SET pin_hash = EXCLUDED.pin_hash,
        updated_at = now();

  UPDATE public.users
  SET has_pin = TRUE,
      failed_pin_attempts = 0,
      pin_locked_until = NULL
  WHERE id = v_user_id;

  INSERT INTO public.security_audit_logs (user_id, event_type, severity, details)
  VALUES (
    v_user_id,
    CASE WHEN v_has_pin THEN 'PIN_CHANGED' ELSE 'PIN_INITIALIZED' END,
    'INFO',
    jsonb_build_object('has_previous_pin', v_has_pin)
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'message', 'PIN Transaksi 6 digit berhasil disimpan.'
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. RPC: Save Smart Purpose Auto-Split Rules (PIN-Guarded & 100% Validated)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_split_rules(
  p_pin TEXT,
  p_rules JSONB,
  p_actor_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_pin_check JSONB;
  v_total_pct NUMERIC(6, 2) := 0;
  v_item JSONB;
  v_pct NUMERIC(5, 2);
  v_idx INT := 0;
  v_prev_balance NUMERIC(20, 2);
  v_saved_rules JSONB := '[]'::jsonb;
  v_inserted public.split_rules%ROWTYPE;
BEGIN
  v_user_id := public.resolve_actor_user_id(p_actor_user_id);

  v_pin_check := public._verify_pin_state(v_user_id, p_pin, 'SAVE_SPLIT_RULES');
  IF NOT (v_pin_check->>'ok')::BOOLEAN THEN
    RETURN v_pin_check;
  END IF;

  IF p_rules IS NULL OR jsonb_typeof(p_rules) <> 'array' OR jsonb_array_length(p_rules) < 1 OR jsonb_array_length(p_rules) > 6 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INVALID_RULES_COUNT',
      'message', 'Aturan Auto-Split wajib berisi 1 hingga 6 pos rekening tujuan.'
    );
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rules)
  LOOP
    v_pct := ROUND((v_item->>'percentage_share')::NUMERIC, 2);
    IF v_pct IS NULL OR v_pct <= 0 OR v_pct > 100 THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'code', 'INVALID_PERCENTAGE',
        'message', 'Setiap pos Auto-Split wajib memiliki persentase lebih dari 0%.'
      );
    END IF;
    v_total_pct := v_total_pct + v_pct;
  END LOOP;

  IF v_total_pct <> 100.00 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INVALID_SPLIT_TOTAL',
      'message', format('Total alokasi Auto-Split harus tepat 100%% (saat ini %s%%).', v_total_pct)
    );
  END IF;

  -- Preserve existing accumulated balances per account_number + category before rotating rules
  CREATE TEMP TABLE IF NOT EXISTS _tmp_prev_split_balances (
    category public.split_category,
    account_number TEXT,
    allocated_balance_idr NUMERIC(20, 2)
  ) ON COMMIT DROP;
  TRUNCATE _tmp_prev_split_balances;

  INSERT INTO _tmp_prev_split_balances (category, account_number, allocated_balance_idr)
  SELECT category, account_number, SUM(allocated_balance_idr)
  FROM public.split_rules
  WHERE user_id = v_user_id AND is_active = TRUE
  GROUP BY category, account_number;

  UPDATE public.split_rules
  SET is_active = FALSE
  WHERE user_id = v_user_id AND is_active = TRUE;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rules)
  LOOP
    v_idx := v_idx + 1;

    SELECT COALESCE(allocated_balance_idr, 0) INTO v_prev_balance
    FROM _tmp_prev_split_balances
    WHERE category = (v_item->>'category')::public.split_category
      AND account_number = TRIM(v_item->>'account_number')
    LIMIT 1;

    DELETE FROM _tmp_prev_split_balances
    WHERE category = (v_item->>'category')::public.split_category
      AND account_number = TRIM(v_item->>'account_number');

    INSERT INTO public.split_rules (
      user_id,
      category,
      title,
      recipient_name,
      bank_or_ewallet_name,
      account_number,
      beneficiary_user_id,
      percentage_share,
      allocated_balance_idr,
      sort_order,
      is_active
    )
    VALUES (
      v_user_id,
      (v_item->>'category')::public.split_category,
      TRIM(v_item->>'title'),
      TRIM(v_item->>'recipient_name'),
      TRIM(v_item->>'bank_or_ewallet_name'),
      TRIM(v_item->>'account_number'),
      NULLIF(v_item->>'beneficiary_user_id', '')::UUID,
      ROUND((v_item->>'percentage_share')::NUMERIC, 2),
      COALESCE(v_prev_balance, 0),
      v_idx,
      TRUE
    )
    RETURNING * INTO v_inserted;

    v_saved_rules := v_saved_rules || jsonb_build_array(to_jsonb(v_inserted));
  END LOOP;

  INSERT INTO public.security_audit_logs (user_id, event_type, severity, details)
  VALUES (
    v_user_id,
    'SPLIT_RULES_UPDATED',
    'INFO',
    jsonb_build_object('rules_count', v_idx)
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'rules', v_saved_rules
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RPC: Simulate Virtual Multi-Currency Wallet Deposit
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.simulate_wallet_deposit(
  p_currency public.currency_code,
  p_amount NUMERIC,
  p_actor_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_clean_amount NUMERIC(20, 4);
  v_wallet public.wallets%ROWTYPE;
BEGIN
  v_user_id := public.resolve_actor_user_id(p_actor_user_id);
  v_clean_amount := ROUND(p_amount, 4);

  IF v_clean_amount IS NULL OR v_clean_amount <= 0 OR v_clean_amount > 10000000000 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INVALID_DEPOSIT_AMOUNT',
      'message', 'Nominal deposit tidak valid.'
    );
  END IF;

  INSERT INTO public.wallets (user_id, currency_code, available_balance, locked_escrow_balance)
  VALUES (v_user_id, p_currency, 0, 0)
  ON CONFLICT (user_id, currency_code) DO NOTHING;

  UPDATE public.wallets
  SET available_balance = available_balance + v_clean_amount
  WHERE user_id = v_user_id AND currency_code = p_currency
  RETURNING * INTO v_wallet;

  INSERT INTO public.transactions_ledger (
    user_id,
    entry_type,
    direction,
    currency_code,
    amount,
    available_balance_after,
    locked_escrow_after,
    description,
    metadata
  )
  VALUES (
    v_user_id,
    'DEPOSIT',
    'CREDIT',
    p_currency,
    v_clean_amount,
    v_wallet.available_balance,
    v_wallet.locked_escrow_balance,
    format('Top-up simulasi Virtual Wallet %s', p_currency),
    jsonb_build_object('source', 'virtual_wallet_deposit')
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'wallet', to_jsonb(v_wallet)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Internal Core Settlement Helper: Atomic Match + Escrow Release + Auto-Split
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._settle_single_match(
  p_sell_order_id UUID,
  p_buy_order_id UUID,
  p_requested_fx NUMERIC,
  p_exec_rate NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sell public.p2p_orders%ROWTYPE;
  v_buy public.p2p_orders%ROWTYPE;
  v_match_fx NUMERIC(20, 4);
  v_settled_idr NUMERIC(20, 2);
  v_sell_new_filled NUMERIC(20, 4);
  v_buy_new_filled NUMERIC(20, 4);
  v_sell_new_status public.order_status;
  v_buy_new_status public.order_status;
  v_buyer_refund_idr NUMERIC(20, 4) := 0;
  v_bank_saved_idr NUMERIC(20, 2);
  v_receipt_no TEXT;
  v_match_id UUID;
  v_seller_fx_wallet public.wallets%ROWTYPE;
  v_seller_idr_wallet public.wallets%ROWTYPE;
  v_buyer_idr_wallet public.wallets%ROWTYPE;
  v_buyer_fx_wallet public.wallets%ROWTYPE;
  v_beneficiary_wallet public.wallets%ROWTYPE;
  v_has_active_splits BOOLEAN := FALSE;
  v_rule RECORD;
  v_alloc_idr NUMERIC(20, 2);
  v_sum_alloc_idr NUMERIC(20, 2) := 0;
  v_dust_idr NUMERIC(20, 2) := 0;
  v_split_json JSONB := '[]'::jsonb;
  v_seller_ledger_id UUID;
BEGIN
  -- 1. Lock both orders in canonical UUID ascending order to prevent deadlocks
  PERFORM 1
  FROM public.p2p_orders
  WHERE id IN (p_sell_order_id, p_buy_order_id)
  ORDER BY id ASC
  FOR UPDATE;

  SELECT * INTO v_sell FROM public.p2p_orders WHERE id = p_sell_order_id;
  SELECT * INTO v_buy FROM public.p2p_orders WHERE id = p_buy_order_id;

  IF v_sell.status NOT IN ('OPEN', 'PARTIAL') OR v_buy.status NOT IN ('OPEN', 'PARTIAL') THEN
    RETURN NULL;
  END IF;

  v_match_fx := ROUND(
    LEAST(
      p_requested_fx,
      v_sell.amount - v_sell.filled_amount,
      v_buy.amount - v_buy.filled_amount
    ),
    4
  );

  IF v_match_fx <= 0 THEN
    RETURN NULL;
  END IF;

  -- Floor guarantees sum of partial fills never exceeds CEIL buyer locked escrow
  v_settled_idr := FLOOR(v_match_fx * p_exec_rate);
  IF v_settled_idr <= 0 OR v_settled_idr > v_buy.remaining_escrow_amount THEN
    RETURN NULL;
  END IF;

  v_sell_new_filled := v_sell.filled_amount + v_match_fx;
  v_buy_new_filled := v_buy.filled_amount + v_match_fx;

  v_sell_new_status := CASE WHEN v_sell_new_filled >= v_sell.amount THEN 'FILLED' ELSE 'PARTIAL' END;
  v_buy_new_status := CASE WHEN v_buy_new_filled >= v_buy.amount THEN 'FILLED' ELSE 'PARTIAL' END;

  -- If buyer order is completely filled and executed below buyer's limit rate, refund surplus escrow
  IF v_buy_new_status = 'FILLED' THEN
    v_buyer_refund_idr := v_buy.remaining_escrow_amount - v_settled_idr;
  END IF;

  -- Ensure all target wallets exist before canonical locking
  INSERT INTO public.wallets (user_id, currency_code)
  VALUES
    (v_sell.user_id, v_sell.base_currency),
    (v_sell.user_id, 'IDR'),
    (v_buy.user_id, 'IDR'),
    (v_buy.user_id, v_buy.base_currency)
  ON CONFLICT (user_id, currency_code) DO NOTHING;

  INSERT INTO public.wallets (user_id, currency_code)
  SELECT DISTINCT beneficiary_user_id, 'IDR'::public.currency_code
  FROM public.split_rules
  WHERE user_id = v_sell.user_id
    AND is_active = TRUE
    AND beneficiary_user_id IS NOT NULL
  ON CONFLICT (user_id, currency_code) DO NOTHING;

  -- 2. Canonical lock across all affected wallets (sorted by user_id, currency_code)
  PERFORM 1
  FROM public.wallets
  WHERE (user_id = v_sell.user_id AND currency_code IN (v_sell.base_currency, 'IDR'))
     OR (user_id = v_buy.user_id AND currency_code IN (v_buy.base_currency, 'IDR'))
     OR (
       currency_code = 'IDR' AND user_id IN (
         SELECT beneficiary_user_id
         FROM public.split_rules
         WHERE user_id = v_sell.user_id AND is_active = TRUE AND beneficiary_user_id IS NOT NULL
       )
     )
  ORDER BY user_id ASC, currency_code ASC
  FOR UPDATE;

  -- 3. Update Sell & Buy Orders
  UPDATE public.p2p_orders
  SET filled_amount = v_sell_new_filled,
      remaining_escrow_amount = remaining_escrow_amount - v_match_fx,
      status = v_sell_new_status
  WHERE id = v_sell.id;

  UPDATE public.p2p_orders
  SET filled_amount = v_buy_new_filled,
      remaining_escrow_amount = remaining_escrow_amount - v_settled_idr - v_buyer_refund_idr,
      status = v_buy_new_status
  WHERE id = v_buy.id;

  -- 4. Check whether Seller uses Smart Purpose Auto-Split
  IF v_sell.auto_split_enabled THEN
    SELECT EXISTS (
      SELECT 1 FROM public.split_rules
      WHERE user_id = v_sell.user_id AND is_active = TRUE
    ) INTO v_has_active_splits;
  END IF;

  -- Benchmark traditional bank ~6% hidden cost saved (World Bank remittance benchmark)
  v_bank_saved_idr := ROUND(v_settled_idr * 0.06, 0);
  v_receipt_no := 'KU-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.order_matches (
    sell_order_id,
    buy_order_id,
    seller_user_id,
    buyer_user_id,
    base_currency,
    matched_fx_amount,
    execution_rate,
    settled_idr_amount,
    bank_fee_saved_idr,
    auto_split_applied,
    receipt_number
  )
  VALUES (
    v_sell.id,
    v_buy.id,
    v_sell.user_id,
    v_buy.user_id,
    v_sell.base_currency,
    v_match_fx,
    p_exec_rate,
    v_settled_idr,
    v_bank_saved_idr,
    v_has_active_splits,
    v_receipt_no
  )
  RETURNING id INTO v_match_id;

  -- 5. Release Seller's FX Escrow
  UPDATE public.wallets
  SET locked_escrow_balance = locked_escrow_balance - v_match_fx
  WHERE user_id = v_sell.user_id AND currency_code = v_sell.base_currency
  RETURNING * INTO v_seller_fx_wallet;

  INSERT INTO public.transactions_ledger (
    user_id, order_id, match_id, entry_type, direction, currency_code,
    amount, available_balance_after, locked_escrow_after, exchange_rate,
    receipt_number, description
  )
  VALUES (
    v_sell.user_id, v_sell.id, v_match_id, 'SWAP_SETTLEMENT_DEBIT', 'DEBIT', v_sell.base_currency,
    v_match_fx, v_seller_fx_wallet.available_balance, v_seller_fx_wallet.locked_escrow_balance, p_exec_rate,
    v_receipt_no, format('Pelepasan Escrow P2P %s %s pada kurs tengah 0%% spread', v_match_fx, v_sell.base_currency)
  );

  -- 6. Release Buyer's IDR Escrow (+ price-improvement refund if any) & Credit Buyer's FX Wallet
  UPDATE public.wallets
  SET locked_escrow_balance = locked_escrow_balance - v_settled_idr - v_buyer_refund_idr,
      available_balance = available_balance + v_buyer_refund_idr
  WHERE user_id = v_buy.user_id AND currency_code = 'IDR'
  RETURNING * INTO v_buyer_idr_wallet;

  INSERT INTO public.transactions_ledger (
    user_id, order_id, match_id, entry_type, direction, currency_code,
    amount, available_balance_after, locked_escrow_after, exchange_rate,
    receipt_number, description, metadata
  )
  VALUES (
    v_buy.user_id, v_buy.id, v_match_id, 'SWAP_SETTLEMENT_DEBIT', 'DEBIT', 'IDR',
    v_settled_idr, v_buyer_idr_wallet.available_balance, v_buyer_idr_wallet.locked_escrow_balance, p_exec_rate,
    v_receipt_no, format('Penyelesaian pembelian %s %s via P2P Mid-Market', v_match_fx, v_buy.base_currency),
    jsonb_build_object('refunded_surplus_escrow_idr', v_buyer_refund_idr)
  );

  IF v_buyer_refund_idr > 0 THEN
    INSERT INTO public.transactions_ledger (
      user_id, order_id, match_id, entry_type, direction, currency_code,
      amount, available_balance_after, locked_escrow_after, exchange_rate,
      receipt_number, description
    )
    VALUES (
      v_buy.user_id, v_buy.id, v_match_id, 'ESCROW_RELEASE', 'CREDIT', 'IDR',
      v_buyer_refund_idr, v_buyer_idr_wallet.available_balance, v_buyer_idr_wallet.locked_escrow_balance, p_exec_rate,
      v_receipt_no, 'Pengembalian selisih Escrow Limit Swap (eksekusi di kurs lebih hemat)'
    );
  END IF;

  UPDATE public.wallets
  SET available_balance = available_balance + v_match_fx
  WHERE user_id = v_buy.user_id AND currency_code = v_buy.base_currency
  RETURNING * INTO v_buyer_fx_wallet;

  INSERT INTO public.transactions_ledger (
    user_id, order_id, match_id, entry_type, direction, currency_code,
    amount, available_balance_after, locked_escrow_after, exchange_rate,
    bank_fee_saved_idr, receipt_number, description
  )
  VALUES (
    v_buy.user_id, v_buy.id, v_match_id, 'SWAP_SETTLEMENT_CREDIT', 'CREDIT', v_buy.base_currency,
    v_match_fx, v_buyer_fx_wallet.available_balance, v_buyer_fx_wallet.locked_escrow_balance, p_exec_rate,
    v_bank_saved_idr, v_receipt_no, format('Dana valas masuk +%s %s (0%% spread)', v_match_fx, v_buy.base_currency)
  );

  -- 7. Distribute Seller's IDR Proceeds: Smart Purpose Auto-Split OR Direct IDR Wallet
  IF v_has_active_splits THEN
    CREATE TEMP TABLE IF NOT EXISTS _tmp_split_calc (
      seq INT,
      rule_id UUID,
      category public.split_category,
      title TEXT,
      recipient_name TEXT,
      bank_or_ewallet_name TEXT,
      account_number TEXT,
      beneficiary_user_id UUID,
      percentage_share NUMERIC(5, 2),
      allocated_idr NUMERIC(20, 2)
    ) ON COMMIT DROP;
    TRUNCATE _tmp_split_calc;

    INSERT INTO _tmp_split_calc (
      seq, rule_id, category, title, recipient_name, bank_or_ewallet_name,
      account_number, beneficiary_user_id, percentage_share, allocated_idr
    )
    SELECT
      ROW_NUMBER() OVER (ORDER BY sort_order ASC, created_at ASC),
      id, category, title, recipient_name, bank_or_ewallet_name,
      account_number, beneficiary_user_id, percentage_share,
      FLOOR(v_settled_idr * percentage_share / 100.0)
    FROM public.split_rules
    WHERE user_id = v_sell.user_id AND is_active = TRUE
    ORDER BY sort_order ASC, created_at ASC;

    SELECT COALESCE(SUM(allocated_idr), 0) INTO v_sum_alloc_idr FROM _tmp_split_calc;
    v_dust_idr := v_settled_idr - v_sum_alloc_idr;

    IF v_dust_idr > 0 THEN
      UPDATE _tmp_split_calc
      SET allocated_idr = allocated_idr + v_dust_idr
      WHERE seq = 1;
    END IF;

    SELECT jsonb_agg(
      jsonb_build_object(
        'rule_id', rule_id,
        'category', category,
        'title', title,
        'recipient_name', recipient_name,
        'bank_or_ewallet_name', bank_or_ewallet_name,
        'account_number', account_number,
        'percentage_share', percentage_share,
        'allocated_idr_amount', allocated_idr
      ) ORDER BY seq ASC
    ) INTO v_split_json
    FROM _tmp_split_calc;

    SELECT * INTO v_seller_idr_wallet
    FROM public.wallets
    WHERE user_id = v_sell.user_id AND currency_code = 'IDR';

    INSERT INTO public.transactions_ledger (
      user_id, order_id, match_id, entry_type, direction, currency_code,
      amount, available_balance_after, locked_escrow_after, exchange_rate,
      bank_fee_saved_idr, receipt_number, auto_split_breakdown, description
    )
    VALUES (
      v_sell.user_id, v_sell.id, v_match_id, 'AUTO_SPLIT_DISTRIBUTION', 'CREDIT', 'IDR',
      v_settled_idr, v_seller_idr_wallet.available_balance, v_seller_idr_wallet.locked_escrow_balance, p_exec_rate,
      v_bank_saved_idr, v_receipt_no, v_split_json,
      format('Konversi %s %s selesai & terdistribusi otomatis via Smart Auto-Split', v_match_fx, v_sell.base_currency)
    )
    RETURNING id INTO v_seller_ledger_id;

    FOR v_rule IN SELECT * FROM _tmp_split_calc ORDER BY seq ASC
    LOOP
      UPDATE public.split_rules
      SET allocated_balance_idr = allocated_balance_idr + v_rule.allocated_idr
      WHERE id = v_rule.rule_id;

      INSERT INTO public.split_distributions (
        match_id, ledger_id, sender_user_id, beneficiary_user_id, split_rule_id,
        category, title, recipient_name, bank_or_ewallet_name, account_number,
        percentage_share, allocated_idr_amount
      )
      VALUES (
        v_match_id, v_seller_ledger_id, v_sell.user_id, v_rule.beneficiary_user_id, v_rule.rule_id,
        v_rule.category, v_rule.title, v_rule.recipient_name, v_rule.bank_or_ewallet_name, v_rule.account_number,
        v_rule.percentage_share, v_rule.allocated_idr
      );

      IF v_rule.beneficiary_user_id IS NOT NULL AND v_rule.allocated_idr > 0 THEN
        UPDATE public.wallets
        SET available_balance = available_balance + v_rule.allocated_idr
        WHERE user_id = v_rule.beneficiary_user_id AND currency_code = 'IDR'
        RETURNING * INTO v_beneficiary_wallet;

        INSERT INTO public.transactions_ledger (
          user_id, order_id, match_id, entry_type, direction, currency_code,
          amount, available_balance_after, locked_escrow_after, exchange_rate,
          receipt_number, description, metadata
        )
        VALUES (
          v_rule.beneficiary_user_id, v_sell.id, v_match_id, 'AUTO_SPLIT_DISTRIBUTION', 'CREDIT', 'IDR',
          v_rule.allocated_idr, v_beneficiary_wallet.available_balance, v_beneficiary_wallet.locked_escrow_balance, p_exec_rate,
          v_receipt_no,
          format('Alokasi masuk %s (%s%%) dari remitansi keluarga', v_rule.title, v_rule.percentage_share),
          jsonb_build_object('category', v_rule.category, 'account_number', v_rule.account_number)
        );
      END IF;
    END LOOP;
  ELSE
    UPDATE public.wallets
    SET available_balance = available_balance + v_settled_idr
    WHERE user_id = v_sell.user_id AND currency_code = 'IDR'
    RETURNING * INTO v_seller_idr_wallet;

    INSERT INTO public.transactions_ledger (
      user_id, order_id, match_id, entry_type, direction, currency_code,
      amount, available_balance_after, locked_escrow_after, exchange_rate,
      bank_fee_saved_idr, receipt_number, description
    )
    VALUES (
      v_sell.user_id, v_sell.id, v_match_id, 'SWAP_SETTLEMENT_CREDIT', 'CREDIT', 'IDR',
      v_settled_idr, v_seller_idr_wallet.available_balance, v_seller_idr_wallet.locked_escrow_balance, p_exec_rate,
      v_bank_saved_idr, v_receipt_no,
      format('Pencairan langsung konversi %s %s ke dompet IDR (0%% spread)', v_match_fx, v_sell.base_currency)
    );
  END IF;

  RETURN jsonb_build_object(
    'match_id', v_match_id,
    'receipt_number', v_receipt_no,
    'matched_fx_amount', v_match_fx,
    'execution_rate', p_exec_rate,
    'settled_idr_amount', v_settled_idr,
    'bank_fee_saved_idr', v_bank_saved_idr,
    'auto_split_applied', v_has_active_splits,
    'auto_split_breakdown', CASE WHEN v_has_active_splits THEN v_split_json ELSE NULL END
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. RPC: Place P2P Order (Escrow Lock + FIFO Price-Time Matching + Auto-Split)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_p2p_order(
  p_side public.order_side,
  p_base_currency public.currency_code,
  p_amount NUMERIC,
  p_order_type public.order_type,
  p_exchange_rate NUMERIC,
  p_pin TEXT,
  p_auto_split BOOLEAN DEFAULT TRUE,
  p_mid_market_rate NUMERIC DEFAULT NULL,
  p_actor_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_pin_check JSONB;
  v_clean_amount NUMERIC(20, 4);
  v_clean_rate NUMERIC(20, 6);
  v_ref_mid_rate NUMERIC(20, 6);
  v_escrow_currency public.currency_code;
  v_escrow_amount NUMERIC(20, 4);
  v_source_wallet public.wallets%ROWTYPE;
  v_order public.p2p_orders%ROWTYPE;
  v_counter RECORD;
  v_remaining_fx NUMERIC(20, 4);
  v_exec_rate NUMERIC(20, 6);
  v_match_result JSONB;
  v_matches JSONB := '[]'::jsonb;
  v_split_total NUMERIC(6, 2);
BEGIN
  v_user_id := public.resolve_actor_user_id(p_actor_user_id);

  -- 1. Verify 6-digit Transaction PIN first (commits failed attempts if wrong)
  v_pin_check := public._verify_pin_state(v_user_id, p_pin, 'PLACE_P2P_ORDER');
  IF NOT (v_pin_check->>'ok')::BOOLEAN THEN
    RETURN v_pin_check;
  END IF;

  IF p_base_currency = 'IDR' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INVALID_CORRIDOR',
      'message', 'Mata uang dasar (base_currency) harus berupa valuta asing (USD, JPY, SGD, MYR, EUR, atau SAR).'
    );
  END IF;

  v_clean_amount := ROUND(p_amount, 4);
  v_clean_rate := ROUND(p_exchange_rate, 6);
  v_ref_mid_rate := ROUND(COALESCE(p_mid_market_rate, p_exchange_rate), 6);

  IF v_clean_amount IS NULL OR v_clean_amount < 1 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'AMOUNT_TOO_SMALL',
      'message', 'Nominal pertukaran minimal adalah 1 unit valuta asing.'
    );
  END IF;

  IF v_clean_rate IS NULL OR v_clean_rate <= 0 THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INVALID_EXCHANGE_RATE',
      'message', 'Nilai tukar harus lebih besar dari nol.'
    );
  END IF;

  -- If Seller enables Auto-Split, verify active split rules sum to 100% if rules exist
  IF p_side = 'SELL' AND p_auto_split THEN
    SELECT COALESCE(SUM(percentage_share), 0) INTO v_split_total
    FROM public.split_rules
    WHERE user_id = v_user_id AND is_active = TRUE;

    IF v_split_total > 0 AND v_split_total <> 100.00 THEN
      RETURN jsonb_build_object(
        'ok', FALSE,
        'code', 'INVALID_ACTIVE_SPLITS',
        'message', 'Total konfigurasi Smart Purpose Auto-Split belum mencapai 100%.'
      );
    END IF;
  END IF;

  -- 2. Calculate Escrow Lock Requirement
  IF p_side = 'SELL' THEN
    v_escrow_currency := p_base_currency;
    v_escrow_amount := v_clean_amount;
  ELSE
    v_escrow_currency := 'IDR';
    v_escrow_amount := CEIL(v_clean_amount * v_clean_rate);
  END IF;

  -- 3. Lock Source Wallet & Move Funds to Escrow
  SELECT * INTO v_source_wallet
  FROM public.wallets
  WHERE user_id = v_user_id AND currency_code = v_escrow_currency
  FOR UPDATE;

  IF NOT FOUND OR v_source_wallet.available_balance < v_escrow_amount THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'INSUFFICIENT_BALANCE',
      'message', format(
        'Saldo %s tidak mencukupi. Dibutuhkan %s %s, tersedia %s %s.',
        v_escrow_currency,
        v_escrow_amount,
        v_escrow_currency,
        COALESCE(v_source_wallet.available_balance, 0),
        v_escrow_currency
      )
    );
  END IF;

  UPDATE public.wallets
  SET available_balance = available_balance - v_escrow_amount,
      locked_escrow_balance = locked_escrow_balance + v_escrow_amount
  WHERE id = v_source_wallet.id
  RETURNING * INTO v_source_wallet;

  INSERT INTO public.p2p_orders (
    user_id,
    side,
    base_currency,
    target_currency,
    amount,
    filled_amount,
    exchange_rate,
    order_type,
    status,
    locked_escrow_currency,
    locked_escrow_amount,
    remaining_escrow_amount,
    auto_split_enabled
  )
  VALUES (
    v_user_id,
    p_side,
    p_base_currency,
    'IDR',
    v_clean_amount,
    0,
    v_clean_rate,
    p_order_type,
    'OPEN',
    v_escrow_currency,
    v_escrow_amount,
    v_escrow_amount,
    CASE WHEN p_side = 'SELL' THEN p_auto_split ELSE FALSE END
  )
  RETURNING * INTO v_order;

  INSERT INTO public.transactions_ledger (
    user_id, order_id, entry_type, direction, currency_code,
    amount, available_balance_after, locked_escrow_after, exchange_rate,
    description
  )
  VALUES (
    v_user_id, v_order.id, 'ESCROW_LOCK', 'DEBIT', v_escrow_currency,
    v_escrow_amount, v_source_wallet.available_balance, v_source_wallet.locked_escrow_balance, v_clean_rate,
    format('Penguncian dana Escrow untuk order %s %s %s', p_side, v_clean_amount, p_base_currency)
  );

  -- 4. FIFO Price-Time Priority Matching Engine (Supports Full & Partial Fill)
  v_remaining_fx := v_clean_amount;

  IF p_side = 'SELL' THEN
    FOR v_counter IN
      SELECT id, exchange_rate, amount - filled_amount AS open_fx
      FROM public.p2p_orders
      WHERE base_currency = p_base_currency
        AND side = 'BUY'
        AND status IN ('OPEN', 'PARTIAL')
        AND user_id <> v_user_id
        AND exchange_rate >= v_clean_rate
      ORDER BY exchange_rate DESC, created_at ASC
      FOR UPDATE SKIP LOCKED
    LOOP
      EXIT WHEN v_remaining_fx <= 0;

      -- Execute at 0% spread mid-market rate if within [seller_min, buyer_max]; else maker rate
      IF v_ref_mid_rate >= v_clean_rate AND v_ref_mid_rate <= v_counter.exchange_rate THEN
        v_exec_rate := v_ref_mid_rate;
      ELSE
        v_exec_rate := v_counter.exchange_rate;
      END IF;

      v_match_result := public._settle_single_match(
        v_order.id,
        v_counter.id,
        LEAST(v_remaining_fx, v_counter.open_fx),
        v_exec_rate
      );

      IF v_match_result IS NOT NULL THEN
        v_remaining_fx := v_remaining_fx - (v_match_result->>'matched_fx_amount')::NUMERIC;
        v_matches := v_matches || jsonb_build_array(v_match_result);
      END IF;
    END LOOP;
  ELSE
    FOR v_counter IN
      SELECT id, exchange_rate, amount - filled_amount AS open_fx
      FROM public.p2p_orders
      WHERE base_currency = p_base_currency
        AND side = 'SELL'
        AND status IN ('OPEN', 'PARTIAL')
        AND user_id <> v_user_id
        AND exchange_rate <= v_clean_rate
      ORDER BY exchange_rate ASC, created_at ASC
      FOR UPDATE SKIP LOCKED
    LOOP
      EXIT WHEN v_remaining_fx <= 0;

      IF v_ref_mid_rate >= v_counter.exchange_rate AND v_ref_mid_rate <= v_clean_rate THEN
        v_exec_rate := v_ref_mid_rate;
      ELSE
        v_exec_rate := v_counter.exchange_rate;
      END IF;

      v_match_result := public._settle_single_match(
        v_counter.id,
        v_order.id,
        LEAST(v_remaining_fx, v_counter.open_fx),
        v_exec_rate
      );

      IF v_match_result IS NOT NULL THEN
        v_remaining_fx := v_remaining_fx - (v_match_result->>'matched_fx_amount')::NUMERIC;
        v_matches := v_matches || jsonb_build_array(v_match_result);
      END IF;
    END LOOP;
  END IF;

  -- Reload final order state after matching loop
  SELECT * INTO v_order FROM public.p2p_orders WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'order', to_jsonb(v_order),
    'matches', v_matches,
    'matches_count', jsonb_array_length(v_matches)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. RPC: Cancel Open/Partial P2P Order & Refund Remaining Escrow Atomically
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_p2p_order(
  p_order_id UUID,
  p_pin TEXT DEFAULT NULL,
  p_actor_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_pin_check JSONB;
  v_order public.p2p_orders%ROWTYPE;
  v_wallet public.wallets%ROWTYPE;
  v_refund NUMERIC(20, 4);
BEGIN
  v_user_id := public.resolve_actor_user_id(p_actor_user_id);

  IF p_pin IS NOT NULL THEN
    v_pin_check := public._verify_pin_state(v_user_id, p_pin, 'CANCEL_P2P_ORDER');
    IF NOT (v_pin_check->>'ok')::BOOLEAN THEN
      RETURN v_pin_check;
    END IF;
  END IF;

  SELECT * INTO v_order
  FROM public.p2p_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.user_id <> v_user_id THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ORDER_NOT_FOUND',
      'message', 'Pesanan P2P tidak ditemukan.'
    );
  END IF;

  IF v_order.status NOT IN ('OPEN', 'PARTIAL') THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ORDER_NOT_CANCELLABLE',
      'message', format('Pesanan berstatus %s tidak dapat dibatalkan.', v_order.status)
    );
  END IF;

  v_refund := v_order.remaining_escrow_amount;

  UPDATE public.p2p_orders
  SET status = 'CANCELLED',
      remaining_escrow_amount = 0
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  UPDATE public.wallets
  SET locked_escrow_balance = locked_escrow_balance - v_refund,
      available_balance = available_balance + v_refund
  WHERE user_id = v_user_id AND currency_code = v_order.locked_escrow_currency
  RETURNING * INTO v_wallet;

  INSERT INTO public.transactions_ledger (
    user_id, order_id, entry_type, direction, currency_code,
    amount, available_balance_after, locked_escrow_after,
    description
  )
  VALUES (
    v_user_id, v_order.id, 'ESCROW_RELEASE', 'CREDIT', v_order.locked_escrow_currency,
    v_refund, v_wallet.available_balance, v_wallet.locked_escrow_balance,
    format('Pengembalian dana Escrow dari pembatalan order %s %s', v_order.side, v_order.base_currency)
  );

  INSERT INTO public.security_audit_logs (user_id, event_type, severity, details)
  VALUES (
    v_user_id,
    'ORDER_CANCELLED',
    'INFO',
    jsonb_build_object('order_id', v_order.id, 'refunded_escrow', v_refund, 'currency', v_order.locked_escrow_currency)
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'order', to_jsonb(v_order),
    'refunded_amount', v_refund,
    'currency', v_order.locked_escrow_currency
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. RPC: Trigger Resting Limit/Market Sweep When Mid-Market Rate Updates
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sweep_corridor_order_book(
  p_base_currency public.currency_code,
  p_mid_market_rate NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sell RECORD;
  v_buy RECORD;
  v_exec_rate NUMERIC(20, 6);
  v_match_res JSONB;
  v_matches JSONB := '[]'::jsonb;
BEGIN
  -- Also align resting MARKET SELL orders (which lock FX, not IDR) to latest mid-market rate
  UPDATE public.p2p_orders
  SET exchange_rate = ROUND(p_mid_market_rate, 6)
  WHERE base_currency = p_base_currency
    AND side = 'SELL'
    AND order_type = 'MARKET'
    AND status IN ('OPEN', 'PARTIAL');

  FOR v_sell IN
    SELECT id, user_id, exchange_rate, amount - filled_amount AS open_fx
    FROM public.p2p_orders
    WHERE base_currency = p_base_currency
      AND side = 'SELL'
      AND status IN ('OPEN', 'PARTIAL')
    ORDER BY exchange_rate ASC, created_at ASC
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_buy IN
      SELECT id, user_id, exchange_rate, amount - filled_amount AS open_fx
      FROM public.p2p_orders
      WHERE base_currency = p_base_currency
        AND side = 'BUY'
        AND status IN ('OPEN', 'PARTIAL')
        AND user_id <> v_sell.user_id
        AND exchange_rate >= v_sell.exchange_rate
      ORDER BY exchange_rate DESC, created_at ASC
      FOR UPDATE SKIP LOCKED
    LOOP
      IF p_mid_market_rate >= v_sell.exchange_rate AND p_mid_market_rate <= v_buy.exchange_rate THEN
        v_exec_rate := ROUND(p_mid_market_rate, 6);
      ELSE
        v_exec_rate := v_buy.exchange_rate;
      END IF;

      v_match_res := public._settle_single_match(
        v_sell.id,
        v_buy.id,
        LEAST(v_sell.open_fx, v_buy.open_fx),
        v_exec_rate
      );

      IF v_match_res IS NOT NULL THEN
        v_sell.open_fx := v_sell.open_fx - (v_match_res->>'matched_fx_amount')::NUMERIC;
        v_matches := v_matches || jsonb_build_array(v_match_res);
      END IF;

      EXIT WHEN v_sell.open_fx <= 0;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'corridor', p_base_currency,
    'mid_market_rate', p_mid_market_rate,
    'matches_executed', jsonb_array_length(v_matches),
    'matches', v_matches
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. RPC: Verify Ledger & Escrow Mathematical Invariants (Health & Audit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_ledger_integrity()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_escrow_mismatches JSONB;
  v_split_mismatches INT;
  v_negative_wallets INT;
  v_active_orders_count INT;
  v_total_matches_count INT;
  v_total_saved_idr NUMERIC(20, 2);
BEGIN
  -- Check 1: No negative balances
  SELECT COUNT(*) INTO v_negative_wallets
  FROM public.wallets
  WHERE available_balance < 0 OR locked_escrow_balance < 0;

  -- Check 2: For every currency, SUM(wallets.locked_escrow_balance) == SUM(open/partial orders.remaining_escrow_amount)
  WITH wallet_locks AS (
    SELECT currency_code, COALESCE(SUM(locked_escrow_balance), 0) AS wallet_locked
    FROM public.wallets
    GROUP BY currency_code
  ),
  order_locks AS (
    SELECT locked_escrow_currency AS currency_code, COALESCE(SUM(remaining_escrow_amount), 0) AS order_locked
    FROM public.p2p_orders
    WHERE status IN ('OPEN', 'PARTIAL')
    GROUP BY locked_escrow_currency
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'currency', w.currency_code,
    'wallet_locked', w.wallet_locked,
    'order_locked', COALESCE(o.order_locked, 0)
  )), '[]'::jsonb)
  INTO v_escrow_mismatches
  FROM wallet_locks w
  LEFT JOIN order_locks o USING (currency_code)
  WHERE w.wallet_locked <> COALESCE(o.order_locked, 0);

  -- Check 3: Every match with auto_split_applied = TRUE has exact split sum == settled_idr_amount
  SELECT COUNT(*) INTO v_split_mismatches
  FROM (
    SELECT m.id, m.settled_idr_amount, COALESCE(SUM(sd.allocated_idr_amount), 0) AS split_sum
    FROM public.order_matches m
    LEFT JOIN public.split_distributions sd ON sd.match_id = m.id
    WHERE m.auto_split_applied = TRUE
    GROUP BY m.id, m.settled_idr_amount
    HAVING m.settled_idr_amount <> COALESCE(SUM(sd.allocated_idr_amount), 0)
  ) sub;

  SELECT COUNT(*) INTO v_active_orders_count FROM public.p2p_orders WHERE status IN ('OPEN', 'PARTIAL');
  SELECT COUNT(*), COALESCE(SUM(bank_fee_saved_idr), 0)
  INTO v_total_matches_count, v_total_saved_idr
  FROM public.order_matches;

  RETURN jsonb_build_object(
    'healthy', (v_negative_wallets = 0 AND jsonb_array_length(v_escrow_mismatches) = 0 AND v_split_mismatches = 0),
    'negative_wallets', v_negative_wallets,
    'escrow_mismatches', v_escrow_mismatches,
    'split_sum_mismatches', v_split_mismatches,
    'stats', jsonb_build_object(
      'active_order_book_entries', v_active_orders_count,
      'completed_matches', v_total_matches_count,
      'cumulative_bank_fees_saved_idr', v_total_saved_idr
    ),
    'checked_at', now()
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 11. Strict Function Execution Privileges (Prevent Internal RPC Bypass)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.resolve_actor_user_id(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._verify_pin_state(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._settle_single_match(UUID, UUID, NUMERIC, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sweep_corridor_order_book(public.currency_code, NUMERIC) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.sweep_corridor_order_book(public.currency_code, NUMERIC) TO service_role;

REVOKE ALL ON FUNCTION public.set_transaction_pin(TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_transaction_pin(TEXT, TEXT, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.save_split_rules(TEXT, JSONB, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_split_rules(TEXT, JSONB, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.simulate_wallet_deposit(public.currency_code, NUMERIC, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simulate_wallet_deposit(public.currency_code, NUMERIC, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.place_p2p_order(
  public.order_side,
  public.currency_code,
  NUMERIC,
  public.order_type,
  NUMERIC,
  TEXT,
  BOOLEAN,
  NUMERIC,
  UUID
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_p2p_order(
  public.order_side,
  public.currency_code,
  NUMERIC,
  public.order_type,
  NUMERIC,
  TEXT,
  BOOLEAN,
  NUMERIC,
  UUID
) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cancel_p2p_order(UUID, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_p2p_order(UUID, TEXT, UUID) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.verify_ledger_integrity() TO anon, authenticated, service_role;

