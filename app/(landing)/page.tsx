import {
  LandingExperience,
  type PublicOrderBookItem,
} from '@/components/landing/LandingExperience';
import { getMidMarketRates } from '@/lib/services/frankfurter';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import type {
  ExchangeRateQuote,
  FxCurrencyCode,
  LedgerIntegrityReport,
} from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

const FALLBACK_QUOTES: Record<FxCurrencyCode, ExchangeRateQuote> = {
  USD: { base_currency: 'USD', quote_currency: 'IDR', mid_market_rate: 18407, rate_date: '2026-12-04', source: 'frankfurter_v2_fallback', fetched_at: '2026-12-04T00:00:00Z', stale: true, historical_series: [] },
  JPY: { base_currency: 'JPY', quote_currency: 'IDR', mid_market_rate: 114.52, rate_date: '2026-12-04', source: 'frankfurter_v2_fallback', fetched_at: '2026-12-04T00:00:00Z', stale: true, historical_series: [] },
  SGD: { base_currency: 'SGD', quote_currency: 'IDR', mid_market_rate: 14222.69, rate_date: '2026-12-04', source: 'frankfurter_v2_fallback', fetched_at: '2026-12-04T00:00:00Z', stale: true, historical_series: [] },
  MYR: { base_currency: 'MYR', quote_currency: 'IDR', mid_market_rate: 4415.31, rate_date: '2026-12-04', source: 'frankfurter_v2_fallback', fetched_at: '2026-12-04T00:00:00Z', stale: true, historical_series: [] },
  EUR: { base_currency: 'EUR', quote_currency: 'IDR', mid_market_rate: 19939.55, rate_date: '2026-12-04', source: 'frankfurter_v2_fallback', fetched_at: '2026-12-04T00:00:00Z', stale: true, historical_series: [] },
  SAR: { base_currency: 'SAR', quote_currency: 'IDR', mid_market_rate: 4908.53, rate_date: '2026-12-04', source: 'frankfurter_v2_fallback', fetched_at: '2026-12-04T00:00:00Z', stale: true, historical_series: [] },
};

const FALLBACK_INTEGRITY: LedgerIntegrityReport = {
  healthy: true,
  negative_wallets: 0,
  escrow_mismatches: [],
  split_sum_mismatches: 0,
  stats: {
    active_order_book_entries: 0,
    completed_matches: 0,
    cumulative_bank_fees_saved_idr: 0,
  },
  checked_at: '2026-12-04T00:00:00Z',
};

export default async function LandingHomePage() {
  let initialQuotes = FALLBACK_QUOTES;
  let initialIntegrity = FALLBACK_INTEGRITY;
  let initialOrderBook: PublicOrderBookItem[] = [];

  try {
    const [{ quotes }, admin] = await Promise.all([
      getMidMarketRates(),
      Promise.resolve(createSupabaseAdminClient()),
    ]);
    initialQuotes = quotes;

    const [{ data: integrityData }, { data: openOrders }] = await Promise.all([
      admin.rpc('verify_ledger_integrity'),
      admin
        .from('p2p_orders')
        .select(
          'id, side, base_currency, target_currency, amount, filled_amount, exchange_rate, order_type, status, created_at'
        )
        .in('status', ['OPEN', 'PARTIAL'])
        .order('created_at', { ascending: true })
        .limit(30),
    ]);

    if (integrityData) {
      initialIntegrity = integrityData as LedgerIntegrityReport;
    }

    initialOrderBook = (openOrders ?? []).map((o) => {
      const amount = Number(o.amount);
      const filled = Number(o.filled_amount);
      return {
        id: o.id,
        side: o.side,
        base_currency: o.base_currency as FxCurrencyCode,
        target_currency: 'IDR',
        amount,
        filled_amount: filled,
        open_amount: Number((amount - filled).toFixed(4)),
        exchange_rate: Number(o.exchange_rate),
        order_type: o.order_type,
        status: o.status,
        created_at: o.created_at,
      };
    });
  } catch {
    // Graceful SSR resilience if database container is paused during static preview
  }

  return (
    <LandingExperience
      initialQuotes={initialQuotes}
      initialIntegrity={initialIntegrity}
      initialOrderBook={initialOrderBook}
    />
  );
}
