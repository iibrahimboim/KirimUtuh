-- ============================================================================
-- KirimUtuh Local Development & Competition Demo Seed Data
-- Uses official RPCs so every balance, escrow lock, and match is 100% audited
-- ============================================================================

DO $$
DECLARE
  v_sender_id UUID := '11111111-1111-4111-8111-111111111111';
  v_seeker1_id UUID := '22222222-2222-4222-8222-222222222222';
  v_seeker2_id UUID := '33333333-3333-4333-8333-333333333333';
  v_beneficiary_id UUID := '44444444-4444-4444-8444-444444444444';
  v_admin_id UUID := '55555555-5555-4555-8555-555555555555';
  v_pw_hash TEXT := extensions.crypt('KirimUtuh2027!', extensions.gen_salt('bf', 10));
  v_res JSONB;
  v_u RECORD;
BEGIN
  -- 1. Create 5 Multi-Role Auth Users (triggers handle_new_auth_user -> public.users + 7 wallets)
  FOR v_u IN
    SELECT * FROM (VALUES
      (v_sender_id, 'sender@kirimutuh.id', 'Budi Santoso', 'sender', 'JP'),
      (v_seeker1_id, 'seeker1@kirimutuh.id', 'Nadia Putri', 'seeker', 'ID'),
      (v_seeker2_id, 'seeker2@kirimutuh.id', 'Hendra Wijaya', 'seeker', 'ID'),
      (v_beneficiary_id, 'beneficiary@kirimutuh.id', 'Ibu Siti Aminah', 'beneficiary', 'ID'),
      (v_admin_id, 'admin@kirimutuh.id', 'Administrator KirimUtuh', 'admin', 'ID')
    ) AS t(id, email, full_name, role, country_code)
  LOOP
    INSERT INTO auth.users (
      id,
      instance_id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token,
      email_change_token_current,
      reauthentication_token
    )
    VALUES (
      v_u.id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      v_u.email,
      v_pw_hash,
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object(
        'full_name', v_u.full_name,
        'role', v_u.role,
        'country_code', v_u.country_code
      ),
      now(),
      now(),
      '',
      '',
      '',
      '',
      '',
      ''
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO auth.identities (
      id,
      user_id,
      provider_id,
      identity_data,
      provider,
      last_sign_in_at,
      created_at,
      updated_at
    )
    VALUES (
      gen_random_uuid(),
      v_u.id,
      v_u.id::text,
      jsonb_build_object(
        'sub', v_u.id::text,
        'email', v_u.email,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      now(),
      now(),
      now()
    )
    ON CONFLICT DO NOTHING;

    -- Configure 6-digit Transaction PIN ('123456') via official RPC
    PERFORM public.set_transaction_pin('123456', NULL, v_u.id);
  END LOOP;

  -- 2. Seed Baseline Mid-Market Exchange Rates Cache (stale by 2 hours so live API refreshes on boot)
  INSERT INTO public.exchange_rates_cache (base_currency, quote_currency, mid_market_rate, rate_date, source, fetched_at, historical_series)
  VALUES
    ('USD', 'IDR', 18407.000000, CURRENT_DATE, 'frankfurter_v2_seed', now() - interval '2 hours', '[]'::jsonb),
    ('JPY', 'IDR', 114.507000, CURRENT_DATE, 'frankfurter_v2_seed', now() - interval '2 hours', '[]'::jsonb),
    ('SGD', 'IDR', 14222.686000, CURRENT_DATE, 'frankfurter_v2_seed', now() - interval '2 hours', '[]'::jsonb),
    ('MYR', 'IDR', 4416.055000, CURRENT_DATE, 'frankfurter_v2_seed', now() - interval '2 hours', '[]'::jsonb),
    ('EUR', 'IDR', 19941.498000, CURRENT_DATE, 'frankfurter_v2_seed', now() - interval '2 hours', '[]'::jsonb),
    ('SAR', 'IDR', 4908.533000, CURRENT_DATE, 'frankfurter_v2_seed', now() - interval '2 hours', '[]'::jsonb)
  ON CONFLICT (base_currency, quote_currency) DO NOTHING;

  -- 3. Configure Budi's 50% / 30% / 20% Smart Purpose Auto-Split Rules
  v_res := public.save_split_rules(
    '123456',
    jsonb_build_array(
      jsonb_build_object(
        'category', 'ESSENTIAL_LIVING',
        'title', 'Kebutuhan Pokok Keluarga',
        'recipient_name', 'Ibu Siti Aminah',
        'bank_or_ewallet_name', 'BRI',
        'account_number', '034101008942501',
        'beneficiary_user_id', v_beneficiary_id::text,
        'percentage_share', 50
      ),
      jsonb_build_object(
        'category', 'EDUCATION',
        'title', 'Tabungan Pendidikan Anak',
        'recipient_name', 'Raka Santoso',
        'bank_or_ewallet_name', 'Bank Mandiri',
        'account_number', '1330019283746',
        'percentage_share', 30
      ),
      jsonb_build_object(
        'category', 'BUSINESS_CAPITAL',
        'title', 'Modal Usaha Desa',
        'recipient_name', 'Koperasi Tani Makmur',
        'bank_or_ewallet_name', 'BCA',
        'account_number', '8720394812',
        'percentage_share', 20
      )
    ),
    v_sender_id
  );

  IF NOT (v_res->>'ok')::BOOLEAN THEN
    RAISE EXCEPTION 'Seed split rules failed: %', v_res;
  END IF;

  -- 4. Fund Multi-Currency Virtual Wallets via audited RPC
  PERFORM public.simulate_wallet_deposit('USD', 5250, v_sender_id);
  PERFORM public.simulate_wallet_deposit('JPY', 450000, v_sender_id);
  PERFORM public.simulate_wallet_deposit('SAR', 8000, v_sender_id);
  PERFORM public.simulate_wallet_deposit('SGD', 2500, v_sender_id);

  PERFORM public.simulate_wallet_deposit('IDR', 150000000, v_seeker1_id);
  PERFORM public.simulate_wallet_deposit('IDR', 250000000, v_seeker2_id);

  -- 5. Execute 1 Historical Completed Match (250 USD) so Ledger, e-Receipt & Auto-Split have real initial records
  PERFORM public.place_p2p_order('BUY', 'USD', 250, 'MARKET', 18407, '123456', FALSE, 18407, v_seeker2_id);
  PERFORM public.place_p2p_order('SELL', 'USD', 250, 'MARKET', 18407, '123456', TRUE, 18407, v_sender_id);

  -- 6. Populate Active Live P2P Order Book Liquidity Across Corridors (aligned with current mid-market band)
  PERFORM public.place_p2p_order('BUY', 'USD', 400, 'LIMIT', 18650, '123456', FALSE, 18407, v_seeker1_id);
  PERFORM public.place_p2p_order('BUY', 'USD', 600, 'LIMIT', 18600, '123456', FALSE, 18407, v_seeker2_id);
  PERFORM public.place_p2p_order('BUY', 'JPY', 50000, 'LIMIT', 118.00, '123456', FALSE, 114.507, v_seeker1_id);
  PERFORM public.place_p2p_order('BUY', 'SAR', 2000, 'LIMIT', 5020, '123456', FALSE, 4908.533, v_seeker2_id);
  PERFORM public.place_p2p_order('BUY', 'SGD', 500, 'LIMIT', 14450, '123456', FALSE, 14222.686, v_seeker1_id);
  PERFORM public.place_p2p_order('BUY', 'EUR', 300, 'LIMIT', 20250, '123456', FALSE, 19941.498, v_seeker2_id);
END;
$$;
