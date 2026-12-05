import type {
  CurrencyCode,
  ExchangeRateQuote,
  FxCurrencyCode,
  LedgerIntegrityReport,
  OrderSide,
  OrderStatus,
  OrderType,
  SplitCategory,
  UserProfile,
} from '@/lib/types/domain';

export type DashboardView =
  | 'overview'
  | 'swap'
  | 'wallets'
  | 'splits'
  | 'ledger'
  | 'profile';

export interface SecurityAuditLogItem {
  id: string;
  event_type: string;
  severity: 'INFO' | 'WARN' | 'CRITICAL';
  details: Record<string, unknown>;
  created_at: string;
}

export interface EnrichedWalletItem {
  id: string;
  user_id: string;
  currency_code: CurrencyCode;
  available_balance: number;
  locked_escrow_balance: number;
  mid_market_rate_idr: number;
  valuation_idr: number;
  updated_at: string;
}

export interface WalletSummary {
  available_valuation_idr: number;
  locked_escrow_valuation_idr: number;
  total_portfolio_valuation_idr: number;
}

export interface OrderBookRow {
  id: string;
  side: OrderSide;
  base_currency: FxCurrencyCode;
  target_currency: 'IDR';
  amount: number;
  filled_amount: number;
  open_amount: number;
  exchange_rate: number;
  order_type: OrderType;
  status: 'OPEN' | 'PARTIAL';
  created_at: string;
}

export interface UserOrderRow {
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
}

export interface RecentMatchRow {
  id: string;
  base_currency: FxCurrencyCode;
  matched_fx_amount: number;
  execution_rate: number;
  settled_idr_amount: number;
  bank_fee_saved_idr: number;
  auto_split_applied: boolean;
  receipt_number: string;
  created_at: string;
}

export interface SplitRuleItem {
  id?: string;
  category: SplitCategory;
  title: string;
  recipient_name: string;
  bank_or_ewallet_name: string;
  account_number: string;
  beneficiary_user_id?: string | null;
  percentage_share: number;
  allocated_balance_idr?: number;
}

export interface SplitDistributionRow {
  id: string;
  match_id: string;
  category: SplitCategory;
  title: string;
  recipient_name: string;
  bank_or_ewallet_name: string;
  account_number: string;
  percentage_share: number;
  allocated_idr_amount: number;
  created_at: string;
}

export interface LedgerEntryItem {
  id: string;
  order_id: string | null;
  match_id: string | null;
  entry_type: string;
  direction: 'CREDIT' | 'DEBIT';
  currency_code: CurrencyCode;
  amount: number;
  available_balance_after: number;
  locked_escrow_after: number;
  exchange_rate: number | null;
  bank_fee_saved_idr: number;
  receipt_number: string | null;
  auto_split_breakdown: Array<{
    title: string;
    recipient_name: string;
    bank_or_ewallet_name: string;
    percentage_share: number;
    allocated_idr_amount: number;
  }> | null;
  description: string;
  created_at: string;
}

export interface DashboardBootstrapState {
  user: UserProfile | null;
  quotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  wallets: EnrichedWalletItem[];
  walletSummary: WalletSummary;
  orderBook: OrderBookRow[];
  recentMatches: RecentMatchRow[];
  myOrders: UserOrderRow[];
  splitRules: SplitRuleItem[];
  splitDistributions: SplitDistributionRow[];
  ledgerEntries: LedgerEntryItem[];
  cumulativeSavedIdr: number;
  completedSettlements: number;
  integrity: LedgerIntegrityReport;
  securityLogs: SecurityAuditLogItem[];
}
