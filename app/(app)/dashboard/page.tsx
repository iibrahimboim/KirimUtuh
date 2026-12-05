import { DashboardShell } from '@/components/dashboard/DashboardShell';
import type {
  DashboardBootstrapState,
  DashboardView,
} from '@/components/dashboard/types';
import { getMidMarketRates } from '@/lib/services/frankfurter';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  CURRENCY_CODES,
  FX_CURRENCY_CODES,
  type CurrencyCode,
  type ExchangeRateQuote,
  type FxCurrencyCode,
  type LedgerIntegrityReport,
} from '@/lib/types/domain';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import React, { Suspense } from 'react';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Workspace Transaksi | KirimUtuh P2P & Auto-Split',
  description:
    'Dashboard dinamis pertukaran valuta asing P2P 0% spread, dompet multi-mata uang, manajemen Auto-Split keluarga, dan profil keamanan.',
};

const VALID_VIEWS: DashboardView[] = [
  'overview',
  'swap',
  'wallets',
  'splits',
  'ledger',
  'profile',
];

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

interface DashboardPageProps {
  searchParams: Promise<{ view?: string; corridor?: string }>;
}

export default async function DynamicDashboardPage(props: DashboardPageProps) {
  const params = await props.searchParams;
  const initialView: DashboardView = VALID_VIEWS.includes(params.view as DashboardView)
    ? (params.view as DashboardView)
    : 'overview';

  const upperCorridor = params.corridor?.toUpperCase() as FxCurrencyCode;
  const initialCorridor: FxCurrencyCode = FX_CURRENCY_CODES.includes(upperCorridor)
    ? upperCorridor
    : 'USD';

  // Server-side Auth Gate (defense-in-depth alongside root proxy.ts)
  let serverClient: Awaited<ReturnType<typeof createSupabaseServerClient>> | null = null;
  let authUserId: string | null = null;

  try {
    serverClient = await createSupabaseServerClient();
    const {
      data: { user },
    } = await serverClient.auth.getUser();
    authUserId = user?.id ?? null;
  } catch {
    authUserId = null;
  }

  if (!authUserId || !serverClient) {
    const returnParams = new URLSearchParams();
    if (params.view) returnParams.set('view', params.view);
    if (params.corridor) returnParams.set('corridor', params.corridor);
    const nextTarget = returnParams.toString()
      ? `/dashboard?${returnParams.toString()}`
      : '/dashboard';
    redirect(`/login?next=${encodeURIComponent(nextTarget)}`);
  }

  const bootstrap: DashboardBootstrapState = {
    user: null,
    quotes: FALLBACK_QUOTES,
    wallets: CURRENCY_CODES.map((c) => ({
      id: `init-${c}`,
      user_id: authUserId,
      currency_code: c,
      available_balance: 0,
      locked_escrow_balance: 0,
      mid_market_rate_idr: c === 'IDR' ? 1 : FALLBACK_QUOTES[c as FxCurrencyCode].mid_market_rate,
      valuation_idr: 0,
      updated_at: '2026-12-04T00:00:00Z',
    })),
    walletSummary: {
      available_valuation_idr: 0,
      locked_escrow_valuation_idr: 0,
      total_portfolio_valuation_idr: 0,
    },
    orderBook: [],
    recentMatches: [],
    myOrders: [],
    splitRules: [],
    splitDistributions: [],
    ledgerEntries: [],
    cumulativeSavedIdr: 0,
    completedSettlements: 0,
    integrity: FALLBACK_INTEGRITY,
    securityLogs: [],
  };

  try {
    const [{ quotes }, admin] = await Promise.all([
      getMidMarketRates(),
      Promise.resolve(createSupabaseAdminClient()),
    ]);
    bootstrap.quotes = quotes;

    const [
      { data: integrityData },
      { data: openOrders },
      { data: matches },
      { data: profile },
      { data: userWallets },
      { data: userOrders },
      { data: userRules },
      { data: userDists },
      { data: userLedger },
      { data: userSecurityLogs },
    ] = await Promise.all([
      admin.rpc('verify_ledger_integrity'),
      admin
        .from('p2p_orders')
        .select(
          'id, side, base_currency, target_currency, amount, filled_amount, exchange_rate, order_type, status, created_at'
        )
        .in('status', ['OPEN', 'PARTIAL'])
        .order('created_at', { ascending: true })
        .limit(50),
      admin
        .from('order_matches')
        .select(
          'id, base_currency, matched_fx_amount, execution_rate, settled_idr_amount, bank_fee_saved_idr, auto_split_applied, receipt_number, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(20),
      serverClient.from('users').select('*').eq('id', authUserId).single(),
      serverClient
        .from('wallets')
        .select('*')
        .eq('user_id', authUserId)
        .order('currency_code', { ascending: true }),
      serverClient
        .from('p2p_orders')
        .select('*')
        .eq('user_id', authUserId)
        .order('created_at', { ascending: false })
        .limit(50),
      serverClient
        .from('split_rules')
        .select('*')
        .eq('is_active', true)
        .or(`user_id.eq.${authUserId},beneficiary_user_id.eq.${authUserId}`)
        .order('sort_order', { ascending: true }),
      serverClient
        .from('split_distributions')
        .select('*')
        .or(`sender_user_id.eq.${authUserId},beneficiary_user_id.eq.${authUserId}`)
        .order('created_at', { ascending: false })
        .limit(30),
      serverClient
        .from('transactions_ledger')
        .select('*')
        .eq('user_id', authUserId)
        .order('created_at', { ascending: false })
        .limit(80),
      serverClient
        .from('security_audit_logs')
        .select('id, event_type, severity, details, created_at')
        .eq('user_id', authUserId)
        .order('created_at', { ascending: false })
        .limit(15),
    ]);

    if (integrityData) {
      bootstrap.integrity = integrityData as LedgerIntegrityReport;
    }

    bootstrap.orderBook = (openOrders ?? []).map((o) => {
      const amt = Number(o.amount);
      const filled = Number(o.filled_amount);
      return {
        id: o.id,
        side: o.side,
        base_currency: o.base_currency as FxCurrencyCode,
        target_currency: 'IDR',
        amount: amt,
        filled_amount: filled,
        open_amount: Number((amt - filled).toFixed(4)),
        exchange_rate: Number(o.exchange_rate),
        order_type: o.order_type,
        status: o.status,
        created_at: o.created_at,
      };
    });

    bootstrap.recentMatches = (matches ?? []).map((m) => ({
      ...m,
      matched_fx_amount: Number(m.matched_fx_amount),
      execution_rate: Number(m.execution_rate),
      settled_idr_amount: Number(m.settled_idr_amount),
      bank_fee_saved_idr: Number(m.bank_fee_saved_idr),
    }));

    bootstrap.user = profile ?? null;
    bootstrap.securityLogs = (userSecurityLogs ?? []).map((item) => ({
      id: item.id,
      event_type: item.event_type,
      severity: item.severity as 'INFO' | 'WARN' | 'CRITICAL',
      details: (item.details as Record<string, unknown>) ?? {},
      created_at: item.created_at,
    }));

    let availVal = 0;
    let lockVal = 0;
    bootstrap.wallets = (userWallets ?? []).map((w) => {
      const curr = w.currency_code as CurrencyCode;
      const avail = Number(w.available_balance);
      const locked = Number(w.locked_escrow_balance);
      const r = curr === 'IDR' ? 1 : quotes[curr as FxCurrencyCode]?.mid_market_rate ?? 0;
      const aIdr = Math.round(avail * r);
      const lIdr = Math.round(locked * r);
      availVal += aIdr;
      lockVal += lIdr;
      return {
        ...w,
        available_balance: avail,
        locked_escrow_balance: locked,
        mid_market_rate_idr: r,
        valuation_idr: aIdr + lIdr,
      };
    });

    bootstrap.walletSummary = {
      available_valuation_idr: availVal,
      locked_escrow_valuation_idr: lockVal,
      total_portfolio_valuation_idr: availVal + lockVal,
    };

    bootstrap.myOrders = (userOrders ?? []).map((o) => ({
      ...o,
      amount: Number(o.amount),
      filled_amount: Number(o.filled_amount),
      exchange_rate: Number(o.exchange_rate),
      locked_escrow_amount: Number(o.locked_escrow_amount),
      remaining_escrow_amount: Number(o.remaining_escrow_amount),
    }));

    bootstrap.splitRules = (userRules ?? []).map((r) => ({
      ...r,
      percentage_share: Number(r.percentage_share),
      allocated_balance_idr: Number(r.allocated_balance_idr),
    }));

    bootstrap.splitDistributions = (userDists ?? []).map((d) => ({
      ...d,
      percentage_share: Number(d.percentage_share),
      allocated_idr_amount: Number(d.allocated_idr_amount),
    }));

    let savedSum = 0;
    let countSettle = 0;
    bootstrap.ledgerEntries = (userLedger ?? []).map((e) => {
      const s = Number(e.bank_fee_saved_idr ?? 0);
      savedSum += s;
      if (
        e.entry_type === 'AUTO_SPLIT_DISTRIBUTION' ||
        e.entry_type === 'SWAP_SETTLEMENT_CREDIT'
      ) {
        countSettle += 1;
      }
      return {
        ...e,
        amount: Number(e.amount),
        available_balance_after: Number(e.available_balance_after),
        locked_escrow_after: Number(e.locked_escrow_after),
        exchange_rate: e.exchange_rate !== null ? Number(e.exchange_rate) : null,
        bank_fee_saved_idr: s,
      };
    });

    bootstrap.cumulativeSavedIdr = savedSum;
    bootstrap.completedSettlements = countSettle;
  } catch {
    // Graceful SSR resilience if upstream API is momentarily unreachable
  }

  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--ku-bg)]" />}>
      <DashboardShell
        initialState={bootstrap}
        initialView={initialView}
        initialCorridor={initialCorridor}
      />
    </Suspense>
  );
}
