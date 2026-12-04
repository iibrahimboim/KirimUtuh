'use client';

import { CorridorSplineChart } from '@/components/dashboard/CorridorSplineChart';
import type {
  DashboardView,
  OrderBookRow,
  RecentMatchRow,
  SplitRuleItem,
  WalletSummary,
} from '@/components/dashboard/types';
import { LiquidGlassCard } from '@/components/ui/LiquidGlassCard';
import type {
  ExchangeRateQuote,
  FxCurrencyCode,
  LedgerIntegrityReport,
} from '@/lib/types/domain';
import { FX_CURRENCY_CODES } from '@/lib/types/domain';
import React, { useState } from 'react';

interface OverviewPanelProps {
  corridor: FxCurrencyCode;
  onSelectCorridor: (code: FxCurrencyCode) => void;
  onNavigateView: (view: DashboardView) => void;
  quotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  walletSummary: WalletSummary;
  splitRules: SplitRuleItem[];
  cumulativeSavedIdr: number;
  completedSettlements: number;
  integrity: LedgerIntegrityReport;
  orderBook: OrderBookRow[];
  recentMatches: RecentMatchRow[];
  onInspectReceipt: (receiptNumber: string) => void;
}

const SAMPLE_UNITS: Record<FxCurrencyCode, number> = {
  USD: 1000,
  JPY: 150000,
  SAR: 4000,
  SGD: 1500,
  MYR: 4500,
  EUR: 1000,
};

export function OverviewPanel({
  corridor,
  onSelectCorridor,
  onNavigateView,
  quotes,
  walletSummary,
  splitRules,
  cumulativeSavedIdr,
  completedSettlements,
  integrity,
  orderBook,
  recentMatches,
  onInspectReceipt,
}: OverviewPanelProps) {
  const [chartScale, setChartScale] = useState<'BATCH' | 'UNIT'>('BATCH');
  const [portfolioDisplayUnit, setPortfolioDisplayUnit] = useState<'IDR' | 'USD' | 'SAR'>('IDR');

  const activeQuote = quotes[corridor];
  const currentMidRate = activeQuote?.mid_market_rate ?? 18407;
  const series = activeQuote?.historical_series ?? [];

  // Calculate real 14-day rate percentage delta from Frankfurter v2 historical series
  const rateDeltaPct = (() => {
    if (series.length < 2) return 0;
    const first = series[0].rate;
    const last = series[series.length - 1].rate;
    if (!first) return 0;
    return ((last - first) / first) * 100;
  })();

  const cycleCorridor = (dir: -1 | 1) => {
    const idx = FX_CURRENCY_CODES.indexOf(corridor);
    const nextIdx = (idx + dir + FX_CURRENCY_CODES.length) % FX_CURRENCY_CODES.length;
    onSelectCorridor(FX_CURRENCY_CODES[nextIdx]);
  };

  const sampleBatchUnits = SAMPLE_UNITS[corridor];
  const unitMultiplier = chartScale === 'BATCH' ? sampleBatchUnits : 1;
  const kirimUtuhFigureIdr = Math.floor(currentMidRate * unitMultiplier);
  const bankFigureIdr = Math.round(kirimUtuhFigureIdr * 0.94);

  const convertedPortfolioValue = (() => {
    const totalIdr = walletSummary.total_portfolio_valuation_idr;
    if (portfolioDisplayUnit === 'USD') {
      const r = quotes.USD?.mid_market_rate || 18407;
      return `$${(totalIdr / r).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (portfolioDisplayUnit === 'SAR') {
      const r = quotes.SAR?.mid_market_rate || 4908.53;
      return `SAR ${(totalIdr / r).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return `Rp ${totalIdr.toLocaleString('id-ID')}`;
  })();

  const topTwoSplits = splitRules.slice(0, 2);
  const startDateLabel = series[0]?.date ?? activeQuote?.rate_date ?? 'Terbaru';
  const endDateLabel =
    series[series.length - 1]?.date ?? activeQuote?.rate_date ?? 'Hari ini';

  return (
    <div className="space-y-6">
      {/* Top Action Control Row (< > | Configure) matching reference dashboard */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]/70 p-0.5 backdrop-blur-md">
            <button
              type="button"
              onClick={() => cycleCorridor(-1)}
              aria-label="Koridor mata uang sebelumnya"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--ku-text-secondary)] hover:bg-[var(--ku-bg-subtle)] hover:text-[var(--ku-text-primary)]"
            >
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => cycleCorridor(1)}
              aria-label="Koridor mata uang berikutnya"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--ku-text-secondary)] hover:bg-[var(--ku-bg-subtle)] hover:text-[var(--ku-text-primary)]"
            >
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigateView('splits')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]/70 px-3.5 text-xs font-semibold text-[var(--ku-text-primary)] backdrop-blur-md hover:border-[var(--ku-border-strong)]"
          >
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" strokeLinecap="round" />
            </svg>
            <span>Konfigurasi Auto-Split</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--ku-text-muted)]">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-[var(--ku-accent-solid)]"
          />
          <span className="font-mono">
            PostgreSQL Escrow: {integrity.healthy ? 'TERVERIFIKASI' : 'PERIKSA'} ({integrity.stats.active_order_book_entries} order aktif)
          </span>
        </div>
      </div>

      {/* ======================================================================
          4 HORIZONTAL LIQUID-GLASS KPI CARDS (Matching Reference Layout)
         ====================================================================== */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Total Portfolio Valuation + Unit Pills */}
        <LiquidGlassCard className="flex flex-col justify-between p-5">
          <div>
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-[var(--ku-text-secondary)]">
                Valuasi Dompet Utuh
              </h2>
              <span className="rounded-md bg-[var(--ku-accent-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--ku-accent-text)]">
                0% Spread
              </span>
            </header>

            <p className="mt-3 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--ku-text-primary)]">
              {convertedPortfolioValue}
            </p>

            <p className="mt-3 text-xs text-[var(--ku-text-muted)]">
              Terkunci Escrow: Rp {walletSummary.locked_escrow_valuation_idr.toLocaleString('id-ID')}
            </p>

            <div className="mt-2.5 flex items-center gap-1.5" role="group" aria-label="Satuan tampilan valuasi">
              {(['IDR', 'USD', 'SAR'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setPortfolioDisplayUnit(u)}
                  className={`min-h-[44px] min-w-[44px] rounded-lg px-2.5 font-mono text-[11px] font-semibold transition-colors ${
                    portfolioDisplayUnit === u
                      ? 'bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                      : 'bg-[var(--ku-bg-subtle)] text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <footer className="mt-4 flex items-center justify-between border-t border-[var(--ku-border)] pt-3">
            <span className="text-[11px] text-[var(--ku-text-muted)]">7 Dompet Aktif</span>
            <button
              type="button"
              onClick={() => onNavigateView('wallets')}
              aria-label="Kelola saldo Dompet Valas"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--ku-accent-text)] hover:underline"
            >
              <span>Top-Up</span>
            </button>
          </footer>
        </LiquidGlassCard>

        {/* Card 2: Active Corridor Mid-Market Rate */}
        <LiquidGlassCard className="flex flex-col justify-between p-5">
          <div>
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-[var(--ku-text-secondary)]">
                Kurs Tengah ({corridor}/IDR)
              </h2>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                  rateDeltaPct >= 0
                    ? 'bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                    : 'bg-[var(--ku-indigo-soft)] text-[var(--ku-indigo-text)]'
                }`}
              >
                {rateDeltaPct >= 0 ? '+' : ''}
                {rateDeltaPct.toFixed(2)}%
              </span>
            </header>

            <p className="mt-3 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--ku-text-primary)]">
              Rp{' '}
              {currentMidRate.toLocaleString('id-ID', {
                maximumFractionDigits: corridor === 'JPY' ? 2 : 0,
              })}
            </p>

            <p className="mt-3 text-xs leading-relaxed text-[var(--ku-text-muted)]">
              Sumber Frankfurter v2 ({activeQuote?.rate_date ?? 'ECB'}). Bebas markup selisih kurs ganda.
            </p>
          </div>

          <footer className="mt-4 flex items-center justify-between border-t border-[var(--ku-border)] pt-3">
            <span className="font-mono text-[11px] text-[var(--ku-text-muted)]">
              1 {corridor} utuh
            </span>
            <button
              type="button"
              onClick={() => onNavigateView('swap')}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--ku-cyan-text)] hover:underline"
            >
              <span>Tukar {corridor}</span>
            </button>
          </footer>
        </LiquidGlassCard>

        {/* Card 3: Family Smart Auto-Split Allocations (Matching Dual-Badge Card in Reference) */}
        <LiquidGlassCard className="flex flex-col justify-between p-5">
          <div>
            <header>
              <h2 className="text-xs font-medium text-[var(--ku-text-secondary)]">
                Alokasi Auto-Split Keluarga
              </h2>
            </header>

            {topTwoSplits.length > 0 ? (
              <ul className="mt-3.5 space-y-2.5">
                {topTwoSplits.map((rule, idx) => (
                  <li key={rule.title} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                          idx === 0
                            ? 'bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                            : 'bg-[var(--ku-cyan-soft)] text-[var(--ku-cyan-text)]'
                        }`}
                      >
                        {rule.percentage_share}%
                      </span>
                      <span className="truncate text-xs font-medium text-[var(--ku-text-primary)]">
                        {rule.title}
                      </span>
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums text-[var(--ku-text-primary)]">
                      Rp {Number(rule.allocated_balance_idr ?? 0).toLocaleString('id-ID')}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-[var(--ku-text-muted)]">
                Belum ada pos rekening keluarga aktif pada akun ini.
              </p>
            )}
          </div>

          <footer className="mt-4 flex items-center justify-between border-t border-[var(--ku-border)] pt-3">
            <span className="text-[11px] text-[var(--ku-text-muted)]">
              {splitRules.length} Pos Rekening
            </span>
            <button
              type="button"
              onClick={() => onNavigateView('splits')}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]"
            >
              <span>Lihat semua</span>
            </button>
          </footer>
        </LiquidGlassCard>

        {/* Card 4: Cumulative Hidden Fee Savings (X-Ray Analytics) */}
        <LiquidGlassCard className="flex flex-col justify-between p-5">
          <div>
            <header>
              <h2 className="text-xs font-medium text-[var(--ku-text-secondary)]">
                Penghematan Biaya Bank
              </h2>
            </header>

            <p className="mt-3 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--ku-accent-text)]">
              Rp {cumulativeSavedIdr.toLocaleString('id-ID')}
            </p>

            <p className="mt-3 text-xs leading-relaxed text-[var(--ku-text-secondary)]">
              Mengeliminasi rata-rata <strong className="text-[var(--ku-text-primary)]">6.0%</strong>{' '}
              potongan spread & SWIFT pada {completedSettlements} transaksi selesai.
            </p>
          </div>

          <footer className="mt-4 flex items-center justify-between border-t border-[var(--ku-border)] pt-3">
            <span className="text-[11px] text-[var(--ku-text-muted)]">Audit Buku Besar</span>
            <button
              type="button"
              onClick={() => onNavigateView('ledger')}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--ku-accent-text)] hover:underline"
            >
              <span>Buka e-Receipt</span>
            </button>
          </footer>
        </LiquidGlassCard>
      </div>

      {/* ======================================================================
          MAIN LIQUID-GLASS CHART PANEL (Filter Strip + Dual Figures + Spline)
         ====================================================================== */}
      <LiquidGlassCard as="section" refract={false} className="p-5 sm:p-6">
        {/* Filter & Comparison Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ku-border)] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="overview-corridor-select" className="sr-only">
              Pilih koridor grafik
            </label>
            <select
              id="overview-corridor-select"
              value={corridor}
              onChange={(e) => onSelectCorridor(e.target.value as FxCurrencyCode)}
              className="min-h-[44px] rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 font-mono text-xs font-semibold text-[var(--ku-text-primary)]"
            >
              {FX_CURRENCY_CODES.map((c) => (
                <option key={c} value={c}>
                  Koridor {c} / IDR
                </option>
              ))}
            </select>

            <span className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 font-mono text-xs text-[var(--ku-text-secondary)]">
              <span>{startDateLabel} s/d {endDateLabel}</span>
            </span>

            <span className="hidden text-xs text-[var(--ku-text-muted)] md:inline">
              dibandingkan dengan
            </span>

            <span className="hidden min-h-[44px] items-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-xs font-medium text-[var(--ku-text-secondary)] md:inline-flex">
              Bank Konvensional (~6% Potongan)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Skala nominal grafik"
              className="inline-flex rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setChartScale('BATCH')}
                className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                  chartScale === 'BATCH'
                    ? 'bg-[var(--ku-bg-elevated)] text-[var(--ku-text-primary)] shadow-sm'
                    : 'text-[var(--ku-text-muted)] hover:text-[var(--ku-text-primary)]'
                }`}
              >
                Paket {sampleBatchUnits.toLocaleString('en-US')} {corridor}
              </button>
              <button
                type="button"
                onClick={() => setChartScale('UNIT')}
                className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                  chartScale === 'UNIT'
                    ? 'bg-[var(--ku-bg-elevated)] text-[var(--ku-text-primary)] shadow-sm'
                    : 'text-[var(--ku-text-muted)] hover:text-[var(--ku-text-primary)]'
                }`}
              >
                Per 1 {corridor}
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigateView('swap')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--ku-accent-solid)] px-4 text-xs font-semibold text-[var(--ku-accent-on-solid)] shadow-[0_0_20px_-4px_rgba(59,130,246,0.55)] transition-colors hover:bg-[var(--ku-accent-solid-hover)]"
            >
              <span>Kirim / Swap {corridor}</span>
            </button>
          </div>
        </div>

        {/* Dual Underlined Summary Figures (Matching Income / Expenses Row) */}
        <div className="mt-5 flex flex-wrap items-end gap-8">
          <div className="border-b-2 border-[#3b82f6] pb-2">
            <p className="text-xs font-medium text-[var(--ku-text-muted)]">
              Diterima Utuh KirimUtuh ({unitMultiplier.toLocaleString('en-US')} {corridor})
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ku-text-primary)] sm:text-3xl">
              Rp {kirimUtuhFigureIdr.toLocaleString('id-ID')}
            </p>
          </div>

          <div className="pb-2">
            <p className="text-xs font-medium text-[var(--ku-text-muted)]">
              Diterima via Bank Konvensional
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ku-text-secondary)] sm:text-3xl">
              Rp {bankFigureIdr.toLocaleString('id-ID')}
            </p>
          </div>

          <div className="pb-2">
            <p className="text-xs font-medium text-[var(--ku-text-muted)]">
              Selisih Utuh Diselamatkan
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--ku-accent-text)] sm:text-2xl">
              +Rp {(kirimUtuhFigureIdr - bankFigureIdr).toLocaleString('id-ID')}
            </p>
          </div>
        </div>

        {/* Smooth Dual-Spline Interactive SVG Chart */}
        <CorridorSplineChart
          corridor={corridor}
          midMarketRate={currentMidRate}
          series={series}
          unitMultiplier={unitMultiplier}
        />
      </LiquidGlassCard>

      {/* ======================================================================
          BOTTOM LIVE SNAPSHOT ROW: Active P2P Order Book + Recent e-Receipts
         ====================================================================== */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <LiquidGlassCard as="section" className="p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--ku-text-primary)]">
                Likuiditas Antrean P2P Terbuka
              </h2>
              <p className="text-xs text-[var(--ku-text-muted)]">
                Siap dicocokkan instan pada kurs tengah 0% spread
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateView('swap')}
              className="min-h-[44px] rounded-lg px-3 text-xs font-semibold text-[var(--ku-cyan-text)] hover:underline"
            >
              Buka Order Book
            </button>
          </div>

          {orderBook.length === 0 ? (
            <p className="mt-4 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-4 text-xs text-[var(--ku-text-secondary)]">
              Belum ada pesanan aktif. Buat pesanan pertama di menu Kirim & Swap P2P.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[var(--ku-border)]">
              {orderBook.slice(0, 4).map((o) => (
                <li
                  key={o.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        o.side === 'BUY'
                          ? 'bg-[var(--ku-cyan-soft)] text-[var(--ku-cyan-text)]'
                          : 'bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                      }`}
                    >
                      {o.side === 'BUY' ? 'BELI' : 'JUAL'}
                    </span>
                    <span className="ml-2 font-mono font-semibold text-[var(--ku-text-primary)]">
                      {o.open_amount.toLocaleString('en-US')} {o.base_currency}
                    </span>
                  </div>
                  <span className="font-mono text-[var(--ku-text-secondary)]">
                    Batas Rp {o.exchange_rate.toLocaleString('id-ID')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </LiquidGlassCard>

        <LiquidGlassCard as="section" className="p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--ku-text-primary)]">
                Penyelesaian P2P & Smart e-Receipt Terbaru
              </h2>
              <p className="text-xs text-[var(--ku-text-muted)]">
                Klik nomor resi untuk melihat rincian Auto-Split keluarga
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateView('ledger')}
              className="min-h-[44px] rounded-lg px-3 text-xs font-semibold text-[var(--ku-accent-text)] hover:underline"
            >
              Semua Mutasi
            </button>
          </div>

          {recentMatches.length === 0 ? (
            <p className="mt-4 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-4 text-xs text-[var(--ku-text-secondary)]">
              Belum ada pencocokan transaksi pada koridor ini.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[var(--ku-border)]">
              {recentMatches.slice(0, 4).map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-2 py-2 text-xs"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => onInspectReceipt(m.receipt_number)}
                      className="min-h-[44px] font-mono font-semibold text-[var(--ku-accent-text)] underline-offset-4 hover:underline"
                    >
                      {m.receipt_number}
                    </button>
                    <span className="ml-2 text-[var(--ku-text-muted)]">
                      ({m.matched_fx_amount.toLocaleString('en-US')} {m.base_currency})
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-[var(--ku-text-primary)]">
                    Rp {m.settled_idr_amount.toLocaleString('id-ID')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </LiquidGlassCard>
      </div>
    </div>
  );
}
