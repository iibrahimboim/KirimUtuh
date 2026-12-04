-- ============================================================================
-- KirimUtuh Core Relational Schema, Constraints, Realtime & Row Level Security
-- Proposal Alignment: Bab 3.1 - 3.6 (ACID Compliance, Escrow & Multi-Currency)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 1. Domain Enums
-- ----------------------------------------------------------------------------
CREATE TYPE public.currency_code AS ENUM (
  'IDR',
  'USD',
  'JPY',
  'SGD',
  'MYR',
  'EUR',
  'SAR'
);

CREATE TYPE public.user_role AS ENUM (
  'sender',
  'seeker',
  'beneficiary',
  'admin'
);

CREATE TYPE public.order_side AS ENUM (
  'SELL', -- Pengirim Valas: sells base_currency (FX) to receive IDR
  'BUY'   -- Pencari Valas: buys base_currency (FX) paying with IDR
);

CREATE TYPE public.order_type AS ENUM (
  'MARKET',
  'LIMIT'
);

CREATE TYPE public.order_status AS ENUM (
  'OPEN',
  'PARTIAL',
  'FILLED',
  'CANCELLED'
);

CREATE TYPE public.split_category AS ENUM (
  'ESSENTIAL_LIVING',
  'EDUCATION',
  'BUSINESS_CAPITAL',
  'EMERGENCY',
  'HEALTHCARE',
  'CUSTOM'
);

CREATE TYPE public.ledger_entry_type AS ENUM (
  'DEPOSIT',
  'WITHDRAWAL',
  'ESCROW_LOCK',
  'ESCROW_RELEASE',
  'SWAP_SETTLEMENT_CREDIT',
  'SWAP_SETTLEMENT_DEBIT',
  'AUTO_SPLIT_DISTRIBUTION'
);

CREATE TYPE public.ledger_direction AS ENUM (
  'CREDIT',
  'DEBIT'
);

-- ----------------------------------------------------------------------------
-- 2. Shared Timestamp Trigger Helper
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Table: users & Isolated PIN Secrets
-- ----------------------------------------------------------------------------
CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role public.user_role NOT NULL DEFAULT 'sender',
  country_code TEXT NOT NULL DEFAULT 'ID',
  has_pin BOOLEAN NOT NULL DEFAULT FALSE,
  failed_pin_attempts INT NOT NULL DEFAULT 0 CHECK (failed_pin_attempts >= 0),
  pin_locked_until TIMESTAMPTZ,
  is_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Isolated table so bcrypt PIN hashes are never exposed to client SELECT * queries
CREATE TABLE public.user_pin_secrets (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  pin_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_pin_secrets_updated_at
  BEFORE UPDATE ON public.user_pin_secrets
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Table: wallets (Multi-Currency Virtual Wallet + Escrow Balance)
-- ----------------------------------------------------------------------------
CREATE TABLE public.wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  currency_code public.currency_code NOT NULL,
  available_balance NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  locked_escrow_balance NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (locked_escrow_balance >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_wallets_user_currency UNIQUE (user_id, currency_code)
);

CREATE INDEX idx_wallets_user_id ON public.wallets(user_id);

CREATE TRIGGER trg_wallets_updated_at
  BEFORE UPDATE ON public.wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Table: split_rules (Smart Purpose Auto-Split Configuration)
-- ----------------------------------------------------------------------------
CREATE TABLE public.split_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  category public.split_category NOT NULL,
  title TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  bank_or_ewallet_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  beneficiary_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  percentage_share NUMERIC(5, 2) NOT NULL CHECK (percentage_share > 0 AND percentage_share <= 100),
  allocated_balance_idr NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (allocated_balance_idr >= 0),
  sort_order INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_split_rules_user_active ON public.split_rules(user_id, sort_order) WHERE is_active = TRUE;
CREATE INDEX idx_split_rules_beneficiary ON public.split_rules(beneficiary_user_id) WHERE beneficiary_user_id IS NOT NULL;

CREATE TRIGGER trg_split_rules_updated_at
  BEFORE UPDATE ON public.split_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Table: p2p_orders (Live Order Book & Escrow Tracking)
-- ----------------------------------------------------------------------------
CREATE TABLE public.p2p_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  side public.order_side NOT NULL,
  base_currency public.currency_code NOT NULL CHECK (base_currency <> 'IDR'),
  target_currency public.currency_code NOT NULL DEFAULT 'IDR' CHECK (target_currency = 'IDR'),
  amount NUMERIC(20, 4) NOT NULL CHECK (amount > 0),
  filled_amount NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (filled_amount >= 0 AND filled_amount <= amount),
  exchange_rate NUMERIC(20, 6) NOT NULL CHECK (exchange_rate > 0),
  order_type public.order_type NOT NULL,
  status public.order_status NOT NULL DEFAULT 'OPEN',
  locked_escrow_currency public.currency_code NOT NULL,
  locked_escrow_amount NUMERIC(20, 4) NOT NULL CHECK (locked_escrow_amount > 0),
  remaining_escrow_amount NUMERIC(20, 4) NOT NULL CHECK (
    remaining_escrow_amount >= 0 AND remaining_escrow_amount <= locked_escrow_amount
  ),
  auto_split_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Price-Time Priority (FIFO) Partial Indexes for Matching Engine
CREATE INDEX idx_p2p_orders_book_buy
  ON public.p2p_orders(base_currency, exchange_rate DESC, created_at ASC)
  WHERE status IN ('OPEN', 'PARTIAL') AND side = 'BUY';

CREATE INDEX idx_p2p_orders_book_sell
  ON public.p2p_orders(base_currency, exchange_rate ASC, created_at ASC)
  WHERE status IN ('OPEN', 'PARTIAL') AND side = 'SELL';

CREATE INDEX idx_p2p_orders_user ON public.p2p_orders(user_id, created_at DESC);

CREATE TRIGGER trg_p2p_orders_updated_at
  BEFORE UPDATE ON public.p2p_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Table: order_matches (Atomic Match Executions - Full & Partial Fill)
-- ----------------------------------------------------------------------------
CREATE TABLE public.order_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sell_order_id UUID NOT NULL REFERENCES public.p2p_orders(id) ON DELETE RESTRICT,
  buy_order_id UUID NOT NULL REFERENCES public.p2p_orders(id) ON DELETE RESTRICT,
  seller_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  buyer_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  base_currency public.currency_code NOT NULL,
  matched_fx_amount NUMERIC(20, 4) NOT NULL CHECK (matched_fx_amount > 0),
  execution_rate NUMERIC(20, 6) NOT NULL CHECK (execution_rate > 0),
  settled_idr_amount NUMERIC(20, 2) NOT NULL CHECK (settled_idr_amount > 0),
  bank_fee_saved_idr NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (bank_fee_saved_idr >= 0),
  auto_split_applied BOOLEAN NOT NULL DEFAULT FALSE,
  receipt_number TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_order_matches_seller ON public.order_matches(seller_user_id, created_at DESC);
CREATE INDEX idx_order_matches_buyer ON public.order_matches(buyer_user_id, created_at DESC);
CREATE INDEX idx_order_matches_corridor ON public.order_matches(base_currency, created_at DESC);

-- ----------------------------------------------------------------------------
-- 8. Table: transactions_ledger (Immutable Digital Ledger & Smart e-Receipt)
-- ----------------------------------------------------------------------------
CREATE TABLE public.transactions_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  order_id UUID REFERENCES public.p2p_orders(id) ON DELETE SET NULL,
  match_id UUID REFERENCES public.order_matches(id) ON DELETE SET NULL,
  entry_type public.ledger_entry_type NOT NULL,
  direction public.ledger_direction NOT NULL,
  currency_code public.currency_code NOT NULL,
  amount NUMERIC(20, 4) NOT NULL CHECK (amount > 0),
  available_balance_after NUMERIC(20, 4) NOT NULL CHECK (available_balance_after >= 0),
  locked_escrow_after NUMERIC(20, 4) NOT NULL CHECK (locked_escrow_after >= 0),
  exchange_rate NUMERIC(20, 6),
  bank_fee_saved_idr NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (bank_fee_saved_idr >= 0),
  receipt_number TEXT,
  auto_split_breakdown JSONB,
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ledger_user_created ON public.transactions_ledger(user_id, created_at DESC);
CREATE INDEX idx_ledger_receipt ON public.transactions_ledger(receipt_number) WHERE receipt_number IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 9. Table: split_distributions (Per-Pos Family Settlement Allocations)
-- ----------------------------------------------------------------------------
CREATE TABLE public.split_distributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.order_matches(id) ON DELETE RESTRICT,
  ledger_id UUID NOT NULL REFERENCES public.transactions_ledger(id) ON DELETE RESTRICT,
  sender_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  beneficiary_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  split_rule_id UUID REFERENCES public.split_rules(id) ON DELETE SET NULL,
  category public.split_category NOT NULL,
  title TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  bank_or_ewallet_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  percentage_share NUMERIC(5, 2) NOT NULL CHECK (percentage_share > 0 AND percentage_share <= 100),
  allocated_idr_amount NUMERIC(20, 2) NOT NULL CHECK (allocated_idr_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_split_distributions_sender ON public.split_distributions(sender_user_id, created_at DESC);
CREATE INDEX idx_split_distributions_beneficiary ON public.split_distributions(beneficiary_user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 10. Table: exchange_rates_cache (Frankfurter v2 Cache & Historical Series)
-- ----------------------------------------------------------------------------
CREATE TABLE public.exchange_rates_cache (
  base_currency public.currency_code NOT NULL,
  quote_currency public.currency_code NOT NULL DEFAULT 'IDR',
  mid_market_rate NUMERIC(20, 6) NOT NULL CHECK (mid_market_rate > 0),
  rate_date DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'frankfurter_v2',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  historical_series JSONB NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY (base_currency, quote_currency)
);

-- ----------------------------------------------------------------------------
-- 11. Table: security_audit_logs (Admin Security & PIN Compliance Logs)
-- ----------------------------------------------------------------------------
CREATE TABLE public.security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO', 'WARN', 'CRITICAL')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_security_audit_created ON public.security_audit_logs(created_at DESC);
CREATE INDEX idx_security_audit_user ON public.security_audit_logs(user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 12. Auth Signup Trigger: Auto-create Profile + 7 Multi-Currency Wallets
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role public.user_role := 'sender';
  v_full_name TEXT;
  v_country TEXT;
  v_curr public.currency_code;
BEGIN
  IF NEW.raw_user_meta_data ? 'role' AND NEW.raw_user_meta_data->>'role' IN ('sender', 'seeker', 'beneficiary', 'admin') THEN
    v_role := (NEW.raw_user_meta_data->>'role')::public.user_role;
  END IF;

  v_full_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1));
  v_country := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'country_code'), ''), 'ID');

  INSERT INTO public.users (id, email, full_name, role, country_code)
  VALUES (NEW.id, NEW.email, v_full_name, v_role, v_country)
  ON CONFLICT (id) DO NOTHING;

  FOREACH v_curr IN ARRAY ARRAY['IDR', 'USD', 'JPY', 'SGD', 'MYR', 'EUR', 'SAR']::public.currency_code[]
  LOOP
    INSERT INTO public.wallets (user_id, currency_code, available_balance, locked_escrow_balance)
    VALUES (NEW.id, v_curr, 0, 0)
    ON CONFLICT (user_id, currency_code) DO NOTHING;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 13. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_pin_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.split_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p2p_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.split_distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

-- users: read own profile or admin reads all; no direct client writes to role/lockout
CREATE POLICY "users_select_own_or_admin"
  ON public.users FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

-- user_pin_secrets: zero client policies (strictly accessible only via SECURITY DEFINER RPCs)

-- wallets: read own or admin; zero direct INSERT/UPDATE/DELETE from client
CREATE POLICY "wallets_select_own_or_admin"
  ON public.wallets FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

-- split_rules: read own, linked beneficiary, or admin
CREATE POLICY "split_rules_select_related_or_admin"
  ON public.split_rules FOR SELECT
  USING (
    auth.uid() = user_id
    OR auth.uid() = beneficiary_user_id
    OR public.is_admin()
  );

-- p2p_orders: public/anon can view active order book ('OPEN', 'PARTIAL'); owners & admins view all
CREATE POLICY "p2p_orders_select_book_or_own"
  ON public.p2p_orders FOR SELECT
  USING (
    status IN ('OPEN', 'PARTIAL')
    OR auth.uid() = user_id
    OR public.is_admin()
  );

-- order_matches: public market tape or participant/admin
CREATE POLICY "order_matches_select_public_tape"
  ON public.order_matches FOR SELECT
  USING (TRUE);

-- transactions_ledger: read own or admin
CREATE POLICY "ledger_select_own_or_admin"
  ON public.transactions_ledger FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

-- split_distributions: sender, linked beneficiary, or admin
CREATE POLICY "split_distributions_select_related"
  ON public.split_distributions FOR SELECT
  USING (
    auth.uid() = sender_user_id
    OR auth.uid() = beneficiary_user_id
    OR public.is_admin()
  );

-- exchange_rates_cache: publicly readable for live rate ticker & X-Ray calculator
CREATE POLICY "exchange_rates_cache_select_all"
  ON public.exchange_rates_cache FOR SELECT
  USING (TRUE);

-- security_audit_logs: admin or own user logs
CREATE POLICY "security_audit_logs_select_own_or_admin"
  ON public.security_audit_logs FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 14. Enable Supabase Realtime Publications
-- ----------------------------------------------------------------------------
ALTER PUBLICATION supabase_realtime ADD TABLE
  public.p2p_orders,
  public.order_matches,
  public.wallets,
  public.exchange_rates_cache;
