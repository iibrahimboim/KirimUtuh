export const CURRENCY_CODES = [
  'IDR',
  'USD',
  'JPY',
  'SGD',
  'MYR',
  'EUR',
  'SAR',
] as const;

export const FX_CURRENCY_CODES = [
  'USD',
  'JPY',
  'SGD',
  'MYR',
  'EUR',
  'SAR',
] as const;

export type CurrencyCode = (typeof CURRENCY_CODES)[number];
export type FxCurrencyCode = (typeof FX_CURRENCY_CODES)[number];

export type UserRole = 'sender' | 'seeker' | 'beneficiary' | 'admin';
export type OrderSide = 'SELL' | 'BUY';
export type OrderType = 'MARKET' | 'LIMIT';
export type OrderStatus = 'OPEN' | 'PARTIAL' | 'FILLED' | 'CANCELLED';

export type SplitCategory =
  | 'ESSENTIAL_LIVING'
  | 'EDUCATION'
  | 'BUSINESS_CAPITAL'
  | 'EMERGENCY'
  | 'HEALTHCARE'
  | 'CUSTOM';

export type LedgerEntryType =
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'ESCROW_LOCK'
  | 'ESCROW_RELEASE'
  | 'SWAP_SETTLEMENT_CREDIT'
  | 'SWAP_SETTLEMENT_DEBIT'
  | 'AUTO_SPLIT_DISTRIBUTION';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  country_code: string;
  has_pin: boolean;
  failed_pin_attempts: number;
  pin_locked_until: string | null;
  is_verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface WalletRecord {
  id: string;
  user_id: string;
  currency_code: CurrencyCode;
  available_balance: number;
  locked_escrow_balance: number;
  valuation_idr: number;
  updated_at: string;
}

export interface SplitRuleRecord {
  id: string;
  user_id: string;
  category: SplitCategory;
  title: string;
  recipient_name: string;
  bank_or_ewallet_name: string;
  account_number: string;
  beneficiary_user_id: string | null;
  percentage_share: number;
  allocated_balance_idr: number;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface P2pOrderRecord {
  id: string;
  user_id: string;
  side: OrderSide;
  base_currency: FxCurrencyCode;
  target_currency: 'IDR';
  amount: number;
  filled_amount: number;
  exchange_rate: number;
  order_type: OrderType;
  status: OrderStatus;
  locked_escrow_currency: CurrencyCode;
  locked_escrow_amount: number;
  remaining_escrow_amount: number;
  auto_split_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface HistoricalRatePoint {
  date: string;
  rate: number;
}

export interface ExchangeRateQuote {
  base_currency: FxCurrencyCode;
  quote_currency: 'IDR';
  mid_market_rate: number;
  rate_date: string;
  source: string;
  fetched_at: string;
  stale: boolean;
  historical_series: HistoricalRatePoint[];
}

export interface HiddenFeeXRayResult {
  base_currency: FxCurrencyCode;
  amount_fx: number;
  mid_market_rate: number;
  kirimutuh: {
    spread_percent: 0;
    fee_idr: 0;
    effective_rate: number;
    received_idr: number;
  };
  traditional_bank: {
    spread_percent: number;
    correspondent_fee_percent: number;
    total_hidden_loss_percent: number;
    effective_rate: number;
    hidden_spread_loss_idr: number;
    correspondent_fee_idr: number;
    total_fee_loss_idr: number;
    received_idr: number;
  };
  saved_idr: number;
}

export interface AutoSplitAllocationItem {
  rule_id: string;
  category: SplitCategory;
  title: string;
  recipient_name: string;
  bank_or_ewallet_name: string;
  account_number: string;
  percentage_share: number;
  allocated_idr_amount: number;
}

export interface SmartEReceipt {
  receipt_number: string;
  match_id: string;
  executed_at: string;
  base_currency: FxCurrencyCode;
  matched_fx_amount: number;
  mid_market_execution_rate: number;
  settled_idr_amount: number;
  spread_percent: 0;
  bank_fee_saved_idr: number;
  auto_split_applied: boolean;
  auto_split_breakdown: AutoSplitAllocationItem[];
}

export interface LedgerIntegrityReport {
  healthy: boolean;
  negative_wallets: number;
  escrow_mismatches: Array<{
    currency: CurrencyCode;
    wallet_locked: number;
    order_locked: number;
  }>;
  split_sum_mismatches: number;
  stats: {
    active_order_book_entries: number;
    completed_matches: number;
    cumulative_bank_fees_saved_idr: number;
  };
  checked_at: string;
}
