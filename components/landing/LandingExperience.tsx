'use client';

import { KirimUtuhMark } from '@/components/brand/KirimUtuhMark';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { RemittanceGlobe3D } from '@/components/landing/RemittanceGlobe3D';
import { SimulationModal } from '@/components/landing/SimulationModal';
import type {
  ExchangeRateQuote,
  FxCurrencyCode,
  HistoricalRatePoint,
  LedgerIntegrityReport,
} from '@/lib/types/domain';
import { FX_CURRENCY_CODES } from '@/lib/types/domain';
import { motion, useReducedMotion } from 'framer-motion';
import Link from 'next/link';
import React, { useCallback, useMemo, useState } from 'react';

export interface PublicOrderBookItem {
  id: string;
  side: 'SELL' | 'BUY';
  base_currency: FxCurrencyCode;
  target_currency: 'IDR';
  amount: number;
  filled_amount: number;
  open_amount: number;
  exchange_rate: number;
  order_type: 'MARKET' | 'LIMIT';
  status: 'OPEN' | 'PARTIAL';
  created_at: string;
}

interface LandingExperienceProps {
  initialQuotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  initialIntegrity: LedgerIntegrityReport;
  initialOrderBook: PublicOrderBookItem[];
}

const CORRIDOR_META: Record<
  FxCurrencyCode,
  { name: string; symbol: string; sliderMin: number; sliderMax: number; sliderStep: number; defaultAmount: number }
> = {
  USD: { name: 'US Dollar', symbol: '$', sliderMin: 100, sliderMax: 5000, sliderStep: 50, defaultAmount: 1000 },
  JPY: { name: 'Japanese Yen', symbol: '¥', sliderMin: 15000, sliderMax: 750000, sliderStep: 5000, defaultAmount: 150000 },
  SAR: { name: 'Saudi Riyal', symbol: 'SAR ', sliderMin: 400, sliderMax: 20000, sliderStep: 200, defaultAmount: 4000 },
  SGD: { name: 'Singapore Dollar', symbol: 'S$', sliderMin: 150, sliderMax: 6500, sliderStep: 50, defaultAmount: 1500 },
  MYR: { name: 'Malaysian Ringgit', symbol: 'RM', sliderMin: 500, sliderMax: 22000, sliderStep: 250, defaultAmount: 4500 },
  EUR: { name: 'Euro', symbol: '€', sliderMin: 100, sliderMax: 4500, sliderStep: 50, defaultAmount: 1000 },
};

const FAMILY_SPLIT_ACCOUNTS = [
  {
    id: 'essential',
    share: 50,
    title: 'Kebutuhan Pokok Keluarga',
    recipient: 'Ibu Siti Aminah',
    bank: 'BRI • 0341-0100-8942',
    purpose: 'Belanja pangan bulanan, listrik, dan kebutuhan rumah tangga utama',
  },
  {
    id: 'education',
    share: 30,
    title: 'Tabungan Pendidikan Anak',
    recipient: 'Raka Santoso',
    bank: 'Bank Mandiri • 1330-0192-8374',
    purpose: 'Biaya sekolah, buku pelajaran, dan dana pendidikan lanjutan',
  },
  {
    id: 'business',
    share: 20,
    title: 'Modal Usaha Desa',
    recipient: 'Koperasi Tani Makmur',
    bank: 'BCA • 8720-3948-12',
    purpose: 'Tabungan produktif keluarga dan perputaran modal usaha lokal',
  },
] as const;

function buildSparklinePoints(series: HistoricalRatePoint[], width = 108, height = 30): string {
  if (!series || series.length < 2) {
    return `0,${height / 2} ${width},${height / 2}`;
  }
  const values = series.map((p) => p.rate);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  return series
    .map((pt, idx) => {
      const x = (idx / (series.length - 1)) * width;
      const y = height - 4 - ((pt.rate - min) / range) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function LandingExperience({
  initialQuotes,
  initialIntegrity,
  initialOrderBook,
}: LandingExperienceProps) {
  const prefersReducedMotion = useReducedMotion();

  const [quotes, setQuotes] = useState(initialQuotes);
  const [integrity, setIntegrity] = useState(initialIntegrity);
  const [orderBook, setOrderBook] = useState<PublicOrderBookItem[]>(initialOrderBook);

  const [selectedCorridor, setSelectedCorridor] = useState<FxCurrencyCode>('USD');
  const [sliderAmount, setSliderAmount] = useState<number>(1000);
  const [highlightedSplitId, setHighlightedSplitId] = useState<string>('essential');

  // Market & Health async UI states (R-27: Loading, Empty, Error)
  const [bookFilter, setBookFilter] = useState<'ALL' | FxCurrencyCode>('ALL');
  const [loadingRates, setLoadingRates] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [loadingBook, setLoadingBook] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const [checkingLedger, setCheckingLedger] = useState(false);
  const [simModalOpen, setSimModalOpen] = useState(false);

  const handleSelectCorridor = useCallback((code: FxCurrencyCode) => {
    setSelectedCorridor(code);
    setSliderAmount(CORRIDOR_META[code].defaultAmount);
  }, []);

  const corridorConfig = CORRIDOR_META[selectedCorridor];
  const currentMidRate = quotes[selectedCorridor]?.mid_market_rate ?? 18407;

  // Real-time Hidden Fee X-Ray calculation (0% KirimUtuh vs ~6.0% traditional bank loss)
  const xrayMetrics = useMemo(() => {
    const grossIdr = Math.floor(sliderAmount * currentMidRate);
    const spreadLossIdr = Math.round(grossIdr * 0.045);
    const wireFeeIdr = Math.round(grossIdr * 0.015);
    const bankLossIdr = spreadLossIdr + wireFeeIdr;
    const bankNetIdr = Math.max(0, grossIdr - bankLossIdr);

    // Exact whole-Rupiah Auto-Split (50% / 30% / 20%) with dust assigned to primary pos
    const rawAllocations = FAMILY_SPLIT_ACCOUNTS.map((acc) =>
      Math.floor((grossIdr * acc.share) / 100)
    );
    const sumRaw = rawAllocations.reduce((a, b) => a + b, 0);
    const remainderDust = grossIdr - sumRaw;
    rawAllocations[0] += remainderDust;

    return {
      grossIdr,
      spreadLossIdr,
      wireFeeIdr,
      bankLossIdr,
      bankNetIdr,
      savedIdr: grossIdr - bankNetIdr,
      allocations: FAMILY_SPLIT_ACCOUNTS.map((acc, idx) => ({
        ...acc,
        rupiah: rawAllocations[idx],
      })),
    };
  }, [sliderAmount, currentMidRate]);

  const refreshRates = async () => {
    setLoadingRates(true);
    setRatesError(null);
    try {
      const res = await fetch('/api/rates?refresh=true');
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message ?? 'Gagal memperbarui kurs.');
      }
      setQuotes(data.quotes);
    } catch (err) {
      setRatesError(
        err instanceof Error ? err.message : 'Gagal menarik pembaruan kurs dari server.'
      );
    } finally {
      setLoadingRates(false);
    }
  };

  const fetchOrderBook = useCallback(async (filter: 'ALL' | FxCurrencyCode) => {
    setLoadingBook(true);
    setBookError(null);
    try {
      const query = filter === 'ALL' ? '' : `?currency=${filter}`;
      const res = await fetch(`/api/orders${query}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message ?? 'Gagal memuat antrean Order Book.');
      }
      setOrderBook(data.order_book ?? []);
    } catch (err) {
      setBookError(
        err instanceof Error ? err.message : 'Tidak dapat memuat papan antrean P2P.'
      );
    } finally {
      setLoadingBook(false);
    }
  }, []);

  const refreshLedgerHealth = async () => {
    setCheckingLedger(true);
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      if (res.ok && data.ok && data.ledger_integrity) {
        setIntegrity(data.ledger_integrity);
      }
    } finally {
      setCheckingLedger(false);
    }
  };

  const handleFilterChange = (nextFilter: 'ALL' | FxCurrencyCode) => {
    setBookFilter(nextFilter);
    void fetchOrderBook(nextFilter);
  };

  const fadeUpProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 1, y: 12 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-[var(--ku-accent-solid)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-[var(--ku-accent-on-solid)]"
      >
        Lewati ke konten utama
      </a>

      <LandingNavbar onOpenSimulation={() => setSimModalOpen(true)} />

      <main
        id="konten-utama"
        className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-20 sm:px-6 sm:pt-12"
      >
        {/* ====================================================================
            SECTION 1: SPLIT HERO STAGE (Editorial Copy + Interactive 3D Globe)
           ==================================================================== */}
        <motion.section
          {...fadeUpProps}
          aria-labelledby="hero-heading"
          className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12"
        >
          <div className="lg:col-span-7">
            <h1
              id="hero-heading"
              className="text-3xl font-extrabold tracking-tight text-[var(--ku-text-primary)] sm:text-5xl sm:leading-[1.1]"
            >
              Kirim Uang Lintas Negara,{' '}
              <span className="text-[var(--ku-accent-text)]">
                Utuh 100% ke Keluarga.
              </span>
            </h1>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--ku-text-secondary)] sm:text-lg">
              KirimUtuh mempertemukan Pekerja Migran Indonesia dan pekerja lepas global
              langsung dengan pencari valuta asing domestik pada nilai tukar tengah{' '}
              <strong className="font-semibold text-[var(--ku-text-primary)]">
                0% spread
              </strong>
              , dikawal Escrow atomik PostgreSQL serta pembagian otomatis ke rekening
              keluarga.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#fitur-utama"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--ku-accent-solid)] px-5 text-sm font-semibold text-[var(--ku-accent-on-solid)] transition-colors hover:bg-[var(--ku-accent-solid-hover)] active:scale-[0.99]"
              >
                Simulasikan Kirim Utuh
              </a>

              <Link
                href="/docs"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-5 text-sm font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)]"
              >
                Baca Dokumentasi Arsitektur
              </Link>
            </div>

            {/* Verified Architecture Facts (Zero Fabricated User/Uptime Claims per R-17 & R-36) */}
            <dl className="mt-8 grid grid-cols-3 gap-3 border-t border-[var(--ku-border)] pt-6">
              <div>
                <dt className="text-xs text-[var(--ku-text-muted)]">Selisih Kurs Platform</dt>
                <dd className="mt-1 font-mono text-xl font-bold text-[var(--ku-accent-text)]">
                  0.00%
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ku-text-muted)]">Koridor Mata Uang</dt>
                <dd className="mt-1 font-mono text-xl font-bold text-[var(--ku-text-primary)]">
                  6 Valas ke IDR
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ku-text-muted)]">Alokasi Rekening</dt>
                <dd className="mt-1 font-mono text-xl font-bold text-[var(--ku-cyan-text)]">
                  50 / 30 / 20%
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-5">
            <RemittanceGlobe3D
              quotes={quotes}
              selectedCorridor={selectedCorridor}
              onSelectCorridor={handleSelectCorridor}
            />
          </div>
        </motion.section>

        {/* ====================================================================
            SECTION 2: ASYMMETRIC BENTO GRID (Proposal Bab 3.7 - R-05 Override)
           ==================================================================== */}
        <motion.section
          id="fitur-utama"
          {...(prefersReducedMotion
            ? {}
            : {
                initial: { opacity: 0, y: 20 },
                whileInView: { opacity: 1, y: 0 },
                viewport: { once: true, margin: '-60px' },
                transition: { duration: 0.45 },
              })}
          aria-labelledby="bento-heading"
          className="mt-20 scroll-mt-24"
        >
          <div className="mb-6 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2
                id="bento-heading"
                className="text-2xl font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-3xl"
              >
                Transparansi Biaya & Distribusi Otomatis Keluarga
              </h2>
              <p className="mt-1 text-sm text-[var(--ku-text-secondary)]">
                Geser nominal kiriman untuk membedah potongan tersembunyi perbankan dan
                melihat pembagian Rupiah secara langsung.
              </p>
            </div>
            <span className="font-mono text-xs text-[var(--ku-text-muted)]">
              Sumber kurs: Frankfurter API v2 ({quotes[selectedCorridor]?.rate_date})
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {/* BENTO CARD 1 (Span 2): Hidden Fee X-Ray Interactive Slider */}
            <article className="obsidian-surface flex flex-col justify-between rounded-2xl p-5 sm:p-6 md:col-span-2">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 6h18M3 12h18M3 18h12" strokeLinecap="round" />
                      </svg>
                    </span>
                    <h3 className="text-lg font-bold text-[var(--ku-text-primary)]">
                      Hidden Fee X-Ray Slider
                    </h3>
                  </div>

                  {/* Corridor Quick Selector */}
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Mata uang kalkulator X-Ray">
                    {FX_CURRENCY_CODES.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => handleSelectCorridor(code)}
                        className={`min-h-[44px] min-w-[44px] rounded-lg border px-2.5 font-mono text-xs font-semibold transition-colors ${
                          selectedCorridor === code
                            ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                            : 'border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]'
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="xray-amount-slider"
                      className="text-sm font-medium text-[var(--ku-text-secondary)]"
                    >
                      Nominal Kiriman ({corridorConfig.name})
                    </label>
                    <output
                      htmlFor="xray-amount-slider"
                      className="font-mono text-2xl font-bold tabular-nums text-[var(--ku-text-primary)]"
                    >
                      {corridorConfig.symbol}
                      {sliderAmount.toLocaleString('en-US')} {selectedCorridor}
                    </output>
                  </div>

                  <input
                    id="xray-amount-slider"
                    type="range"
                    min={corridorConfig.sliderMin}
                    max={corridorConfig.sliderMax}
                    step={corridorConfig.sliderStep}
                    value={sliderAmount}
                    onChange={(e) => setSliderAmount(Number(e.target.value))}
                    className="ku-slider mt-3 w-full"
                  />

                  <div className="mt-1.5 flex justify-between font-mono text-[11px] text-[var(--ku-text-muted)]">
                    <span>
                      {corridorConfig.symbol}
                      {corridorConfig.sliderMin.toLocaleString('en-US')}
                    </span>
                    <span>
                      Kurs Tengah: Rp{' '}
                      {currentMidRate.toLocaleString('id-ID', {
                        maximumFractionDigits: selectedCorridor === 'JPY' ? 2 : 0,
                      })}
                    </span>
                    <span>
                      {corridorConfig.symbol}
                      {corridorConfig.sliderMax.toLocaleString('en-US')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Side-by-Side Comparison */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] p-4">
                  <p className="text-xs font-semibold text-[var(--ku-accent-text)]">
                    Diterima via KirimUtuh (0% Spread)
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--ku-text-primary)] sm:text-2xl">
                    Rp {xrayMetrics.grossIdr.toLocaleString('id-ID')}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ku-text-secondary)]">
                    Potongan kurs: Rp 0 • Biaya koresponden: Rp 0
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-4">
                  <p className="text-xs font-semibold text-[var(--ku-danger-text)]">
                    Estimasi Bank Konvensional (~6% Biaya)
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--ku-text-secondary)] sm:text-2xl">
                    Rp {xrayMetrics.bankNetIdr.toLocaleString('id-ID')}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ku-text-muted)]">
                    Terpotong ~Rp {xrayMetrics.bankLossIdr.toLocaleString('id-ID')} (4.5% spread + 1.5% SWIFT)
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-4 py-3 text-xs">
                <span className="text-[var(--ku-text-secondary)]">
                  Nilai uang keluarga yang diselamatkan pada transaksi ini:
                </span>
                <span className="font-mono text-sm font-bold text-[var(--ku-accent-text)]">
                  +Rp {xrayMetrics.savedIdr.toLocaleString('id-ID')}
                </span>
              </div>
            </article>

            {/* BENTO CARD 2 (Span 1): Escrow Security & PostgreSQL Atomic Ledger */}
            <article className="obsidian-surface flex flex-col justify-between rounded-2xl p-5 sm:p-6">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-lg border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--ku-accent-text)]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[var(--ku-accent-solid)] animate-pulse"
                    />
                    {integrity.healthy ? 'Escrow Aktif & Valid' : 'Perlu Pemeriksaan'}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--ku-text-muted)]">
                    ACID PG-17
                  </span>
                </div>

                <h3 className="mt-4 text-lg font-bold text-[var(--ku-text-primary)]">
                  Proteksi Buku Besar Atomik
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ku-text-secondary)]">
                  Seluruh perpindahan saldo dikunci di dalam transaksi Supabase PostgreSQL
                  menggunakan <code className="font-mono">SELECT ... FOR UPDATE</code>{' '}
                  untuk mencegah pengeluaran ganda (*double-spending*).
                </p>

                <dl className="mt-5 space-y-2.5 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="text-[var(--ku-text-muted)]">Selisih Kunci Escrow</dt>
                    <dd className="font-mono font-semibold text-[var(--ku-accent-text)]">
                      {integrity.escrow_mismatches.length} Ketidaksesuaian
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[var(--ku-text-muted)]">Order Aktif di Pasar</dt>
                    <dd className="font-mono font-semibold text-[var(--ku-text-primary)]">
                      {integrity.stats.active_order_book_entries} Antrean
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[var(--ku-text-muted)]">Pencocokan Selesai</dt>
                    <dd className="font-mono font-semibold text-[var(--ku-text-primary)]">
                      {integrity.stats.completed_matches} Settlement
                    </dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={refreshLedgerHealth}
                disabled={checkingLedger}
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-4 text-xs font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)] disabled:opacity-60"
              >
                {checkingLedger ? 'Memverifikasi Invarian...' : 'Verifikasi Integritas Ledger'}
              </button>
            </article>

            {/* BENTO CARD 3 (Span 3): Smart Purpose Auto-Split Engine (50% / 30% / 20%) */}
            <article className="obsidian-surface rounded-2xl p-5 sm:p-6 md:col-span-3">
              <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                <div className="lg:col-span-4">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ku-cyan-text)]">
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>DISTRIBUSI POST-SETTLEMENT OTOMATIS</span>
                  </div>

                  <h3 className="mt-2 text-xl font-bold text-[var(--ku-text-primary)]">
                    Smart Purpose Auto-Split Engine
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--ku-text-secondary)]">
                    Begitu pesanan P2P cocok di nilai tukar tengah, total{' '}
                    <strong className="font-mono font-semibold text-[var(--ku-text-primary)]">
                      Rp {xrayMetrics.grossIdr.toLocaleString('id-ID')}
                    </strong>{' '}
                    otomatis dipecah ke tiga rekening tujuan keluarga dalam satu eksekusi
                    atomik tanpa biaya transfer berulang.
                  </p>

                  {/* Proportional Distribution Bar */}
                  <div
                    aria-label="Proporsi alokasi 50 persen Kebutuhan Pokok, 30 persen Pendidikan, 20 persen Modal Usaha"
                    className="mt-5 flex h-3 w-full overflow-hidden rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]"
                  >
                    <div className="h-full w-1/2 bg-[var(--ku-accent-solid)]" />
                    <div className="h-full w-[30%] bg-[var(--ku-cyan-text)]" />
                    <div className="h-full w-1/5 bg-amber-500" />
                  </div>
                  <div className="mt-2 flex justify-between font-mono text-[11px] text-[var(--ku-text-muted)]">
                    <span>50% Pokok</span>
                    <span>30% Pendidikan</span>
                    <span>20% Usaha Desa</span>
                  </div>
                </div>

                {/* 3 Target Family Accounts */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-8">
                  {xrayMetrics.allocations.map((pos, index) => {
                    const isFocused = highlightedSplitId === pos.id;
                    const accentBarColor =
                      index === 0
                        ? 'bg-[var(--ku-accent-solid)]'
                        : index === 1
                          ? 'bg-[var(--ku-cyan-text)]'
                          : 'bg-amber-500';

                    return (
                      <button
                        key={pos.id}
                        type="button"
                        onClick={() => setHighlightedSplitId(pos.id)}
                        onMouseEnter={() => setHighlightedSplitId(pos.id)}
                        aria-pressed={isFocused}
                        className={`flex min-h-[44px] flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                          isFocused
                            ? 'border-[var(--ku-border-strong)] bg-[var(--ku-bg-subtle)]'
                            : 'border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] hover:border-[var(--ku-border-strong)]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[var(--ku-accent-text)]">
                              ALOKASI {pos.share}%
                            </span>
                            <span
                              aria-hidden="true"
                              className={`h-2.5 w-2.5 rounded-full ${accentBarColor}`}
                            />
                          </div>
                          <p className="mt-2 text-sm font-bold text-[var(--ku-text-primary)]">
                            {pos.title}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[var(--ku-text-muted)]">
                            {pos.recipient} • {pos.bank}
                          </p>
                        </div>

                        <div className="mt-4 border-t border-[var(--ku-border)] pt-3">
                          <p className="font-mono text-base font-bold tabular-nums text-[var(--ku-text-primary)]">
                            Rp {pos.rupiah.toLocaleString('id-ID')}
                          </p>
                          <p className="mt-1 text-[11px] leading-snug text-[var(--ku-text-secondary)]">
                            {pos.purpose}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </article>
          </div>
        </motion.section>

        {/* ====================================================================
            SECTION 3: SPLIT MARKET DESK (RHYTHM 3 Break: Live Kurs + Order Book)
           ==================================================================== */}
        <section
          id="live-kurs"
          aria-labelledby="market-desk-heading"
          className="mt-20 scroll-mt-24"
        >
          <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h2
                id="market-desk-heading"
                className="text-2xl font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-3xl"
              >
                Meja Kurs Tengah & Papan Pasar P2P Live
              </h2>
              <p className="mt-1 text-sm text-[var(--ku-text-secondary)]">
                Data kurs tengah ditarik dari Frankfurter API v2, dipasangkan langsung dengan
                likuiditas antrean di PostgreSQL.
              </p>
            </div>

            <button
              type="button"
              onClick={refreshRates}
              disabled={loadingRates}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-4 text-xs font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)] disabled:opacity-60"
            >
              <span>{loadingRates ? 'Menyegarkan Kurs...' : 'Segarkan Kurs Live'}</span>
            </button>
          </div>

          {ratesError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-500/40 bg-[var(--ku-danger-soft)] p-3.5 text-xs font-medium text-[var(--ku-danger-text)]"
            >
              {ratesError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* LEFT PANE: 6 FX Corridors Live Rate & 14-Day Trend */}
            <div className="obsidian-surface overflow-hidden rounded-2xl lg:col-span-5">
              <div className="border-b border-[var(--ku-border)] px-5 py-4">
                <h3 className="text-base font-bold text-[var(--ku-text-primary)]">
                  Kurs Tengah 0% Spread terhadap IDR
                </h3>
                <p className="text-xs text-[var(--ku-text-muted)]">
                  Klik baris mata uang untuk memuat simulasi X-Ray di atas.
                </p>
              </div>

              <div className="divide-y divide-[var(--ku-border)]">
                {FX_CURRENCY_CODES.map((code) => {
                  const q = quotes[code];
                  const active = selectedCorridor === code;
                  const sparkPoints = buildSparklinePoints(q?.historical_series ?? []);

                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => handleSelectCorridor(code)}
                      className={`flex min-h-[56px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors ${
                        active
                          ? 'bg-[var(--ku-accent-soft)]'
                          : 'hover:bg-[var(--ku-bg-subtle)]'
                      }`}
                    >
                      <div>
                        <p className="font-mono text-sm font-bold text-[var(--ku-text-primary)]">
                          {code} <span className="text-[var(--ku-text-muted)]">/ IDR</span>
                        </p>
                        <p className="text-xs text-[var(--ku-text-secondary)]">
                          {CORRIDOR_META[code].name}
                        </p>
                      </div>

                      <svg
                        aria-hidden="true"
                        width="108"
                        height="30"
                        viewBox="0 0 108 30"
                        className="hidden sm:block"
                      >
                        <polyline
                          fill="none"
                          stroke="var(--ku-accent-text)"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={sparkPoints}
                        />
                      </svg>

                      <div className="text-right">
                        <p className="font-mono text-sm font-bold tabular-nums text-[var(--ku-text-primary)]">
                          Rp{' '}
                          {q
                            ? q.mid_market_rate.toLocaleString('id-ID', {
                                maximumFractionDigits: code === 'JPY' ? 2 : 0,
                              })
                            : '0'}
                        </p>
                        <p className="font-mono text-[10px] text-[var(--ku-accent-text)]">
                          0% Spread
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* RIGHT PANE (#p2p-market): Live P2P Order Book with Loading / Empty / Error States */}
            <div
              id="p2p-market"
              className="obsidian-surface flex flex-col justify-between overflow-hidden rounded-2xl scroll-mt-24 lg:col-span-7"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ku-border)] px-5 py-4">
                  <div>
                    <h3 className="text-base font-bold text-[var(--ku-text-primary)]">
                      Antrean Live P2P Order Book
                    </h3>
                    <p className="text-xs text-[var(--ku-text-muted)]">
                      Prioritas Harga-Waktu (FIFO) • Mendukung Full & Partial Fill
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSimModalOpen(true)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--ku-accent-solid)] px-3.5 text-xs font-semibold text-[var(--ku-accent-on-solid)] hover:bg-[var(--ku-accent-solid-hover)]"
                  >
                    Pasang Order Simulasi
                  </button>
                </div>

                {/* Corridor Filter Tabs (Includes MYR which demonstrates honest Empty State per R-27) */}
                <div
                  role="tablist"
                  aria-label="Filter koridor mata uang pada P2P Order Book"
                  className="flex flex-wrap gap-1.5 border-b border-[var(--ku-border)] px-5 py-3"
                >
                  {(['ALL', ...FX_CURRENCY_CODES] as const).map((tab) => {
                    const isSelected = bookFilter === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => handleFilterChange(tab)}
                        className={`min-h-[44px] min-w-[44px] rounded-lg border px-3 font-mono text-xs font-semibold transition-colors ${
                          isSelected
                            ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                            : 'border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]'
                        }`}
                      >
                        {tab === 'ALL' ? 'SEMUA' : tab}
                      </button>
                    );
                  })}
                </div>

                {/* R-27 State 1: Loading State */}
                {loadingBook && (
                  <div
                    aria-busy="true"
                    aria-live="polite"
                    className="space-y-2.5 p-5"
                  >
                    {[1, 2, 3].map((item) => (
                      <div
                        key={item}
                        className="h-12 animate-pulse rounded-xl bg-[var(--ku-bg-subtle)]"
                      />
                    ))}
                  </div>
                )}

                {/* R-27 State 2: Error State */}
                {!loadingBook && bookError && (
                  <div role="alert" className="p-6 text-center">
                    <p className="text-sm font-semibold text-[var(--ku-danger-text)]">
                      {bookError}
                    </p>
                    <button
                      type="button"
                      onClick={() => fetchOrderBook(bookFilter)}
                      className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-4 text-xs font-semibold text-[var(--ku-text-primary)]"
                    >
                      Muat Ulang Order Book
                    </button>
                  </div>
                )}

                {/* R-27 State 3: Empty State */}
                {!loadingBook && !bookError && orderBook.length === 0 && (
                  <div className="p-8 text-center">
                    <p className="text-sm font-semibold text-[var(--ku-text-primary)]">
                      Belum ada antrean aktif untuk koridor{' '}
                      {bookFilter === 'ALL' ? 'ini' : `${bookFilter}/IDR`}.
                    </p>
                    <p className="mt-1 text-xs text-[var(--ku-text-secondary)]">
                      Anda dapat menempatkan pesanan baru di koridor ini atau melihat seluruh
                      koridor aktif lainnya.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {bookFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => handleFilterChange('ALL')}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-4 text-xs font-semibold text-[var(--ku-text-primary)]"
                        >
                          Lihat Semua Koridor
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (bookFilter !== 'ALL') {
                            handleSelectCorridor(bookFilter);
                          }
                          setSimModalOpen(true);
                        }}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--ku-accent-solid)] px-4 text-xs font-semibold text-[var(--ku-accent-on-solid)]"
                      >
                        Buat Antrean Pertama
                      </button>
                    </div>
                  </div>
                )}

                {/* Active Order Book Table */}
                {!loadingBook && !bookError && orderBook.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] font-mono text-[11px] text-[var(--ku-text-muted)]">
                        <tr>
                          <th scope="col" className="px-5 py-3 font-semibold">
                            Sisi & Koridor
                          </th>
                          <th scope="col" className="px-4 py-3 font-semibold">
                            Tersedia
                          </th>
                          <th scope="col" className="px-4 py-3 font-semibold">
                            Batas Kurs
                          </th>
                          <th scope="col" className="px-5 py-3 text-right font-semibold">
                            Status Escrow
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ku-border)]">
                        {orderBook.map((order) => (
                          <tr key={order.id} className="hover:bg-[var(--ku-bg-subtle)]">
                            <td className="px-5 py-3.5">
                              <span
                                className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                                  order.side === 'BUY'
                                    ? 'bg-[var(--ku-cyan-soft)] text-[var(--ku-cyan-text)]'
                                    : 'bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                                }`}
                              >
                                {order.side === 'BUY' ? 'BELI VALAS' : 'JUAL VALAS'}
                              </span>
                              <span className="ml-2 font-mono font-bold text-[var(--ku-text-primary)]">
                                {order.base_currency}/IDR
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-mono font-semibold tabular-nums text-[var(--ku-text-primary)]">
                              {order.open_amount.toLocaleString('en-US')} {order.base_currency}
                            </td>
                            <td className="px-4 py-3.5 font-mono tabular-nums text-[var(--ku-text-secondary)]">
                              Rp{' '}
                              {order.exchange_rate.toLocaleString('id-ID', {
                                maximumFractionDigits: order.base_currency === 'JPY' ? 2 : 0,
                              })}
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono text-[11px] text-[var(--ku-accent-text)]">
                              {order.status} • TERKUNCI
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-5 py-3 text-xs text-[var(--ku-text-secondary)]">
                <span>Ingin memahami skema SQL dan penguncian baris transaksi?</span>
                <Link
                  href="/docs/arsitektur-p2p-matching"
                  className="inline-flex min-h-[44px] items-center font-semibold text-[var(--ku-accent-text)] underline-offset-4 hover:underline"
                >
                  Buka Spesifikasi Teknis P2P
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Structured Footer Landmark (R-39 & R-05 Non-Template Composition) */}
      <footer className="border-t border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-8 sm:flex-row sm:items-center sm:px-6">
          <div>
            <KirimUtuhMark />
            <p className="mt-2 max-w-md text-xs text-[var(--ku-text-secondary)]">
              Karya inovasi Traspac IT Competition 2027 oleh Maulana Ibrahim Hadad
              (SMK Wikrama Bogor). Dibangun di atas Next.js App Router, Supabase
              PostgreSQL 17, dan Frankfurter Exchange Rate API v2.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/docs"
              className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-xs font-semibold text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]"
            >
              Pengenalan
            </Link>
            <Link
              href="/docs/arsitektur-p2p-matching"
              className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-xs font-semibold text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]"
            >
              Arsitektur P2P
            </Link>
            <Link
              href="/docs/panduan-auto-split"
              className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-xs font-semibold text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]"
            >
              Panduan Auto-Split
            </Link>
          </div>
        </div>
      </footer>

      <SimulationModal
        open={simModalOpen}
        onClose={() => setSimModalOpen(false)}
        quotes={quotes}
        initialCurrency={selectedCorridor}
        initialAmount={sliderAmount}
        onOrderSuccess={() => {
          void fetchOrderBook(bookFilter);
          void refreshLedgerHealth();
        }}
      />
    </div>
  );
}
