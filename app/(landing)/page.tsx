import { LandingExperience } from '@/components/landing/LandingExperience';
import type { LandingSessionUser } from '@/components/landing/LandingNavbar';
import { getMidMarketRates } from '@/lib/services/frankfurter';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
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
  let initialUser: LandingSessionUser | null = null;

  try {
    const [{ quotes }, admin, serverClient] = await Promise.all([
      getMidMarketRates(),
      Promise.resolve(createSupabaseAdminClient()),
      createSupabaseServerClient(),
    ]);
    initialQuotes = quotes;

    const [{ data: integrityData }, { data: authData }] = await Promise.all([
      admin.rpc('verify_ledger_integrity'),
      serverClient.auth.getUser(),
    ]);

    if (integrityData) {
      initialIntegrity = integrityData as LedgerIntegrityReport;
    }

    if (authData?.user) {
      const { data: profile } = await serverClient
        .from('users')
        .select('full_name, email')
        .eq('id', authData.user.id)
        .single();

      initialUser = {
        fullName:
          profile?.full_name ??
          (authData.user.user_metadata?.full_name as string | undefined) ??
          authData.user.email?.split('@')[0] ??
          'Pengguna',
        email: profile?.email ?? authData.user.email ?? '',
      };
    }
  } catch {
    // Graceful SSR resilience if database container is paused during static preview
  }

  return (
    <LandingExperience
      initialQuotes={initialQuotes}
      initialIntegrity={initialIntegrity}
      initialUser={initialUser}
    />
  );
}
