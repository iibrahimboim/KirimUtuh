'use client';

import { KirimUtuhMark } from '@/components/brand/KirimUtuhMark';
import {
  LandingNavbar,
  type LandingSessionUser,
} from '@/components/landing/LandingNavbar';
import { ParticleHeroStage } from '@/components/landing/ParticleHeroStage';
import type {
  ExchangeRateQuote,
  FxCurrencyCode,
  HistoricalRatePoint,
  LedgerIntegrityReport,
} from '@/lib/types/domain';
import { FX_CURRENCY_CODES } from '@/lib/types/domain';
import { motion, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import Link from 'next/link';
import React, { useCallback, useMemo, useState } from 'react';

interface LandingExperienceProps {
  initialQuotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  initialIntegrity: LedgerIntegrityReport;
  initialUser: LandingSessionUser | null;
}

const CORRIDOR_META: Record<
  FxCurrencyCode,
  {
    name: string;
    symbol: string;
    sliderMin: number;
    sliderMax: number;
    sliderStep: number;
    defaultAmount: number;
  }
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
    title: 'Kebutuhan Pokok',
    recipient: 'Ibu Siti Aminah • BRI',
  },
  {
    id: 'education',
    share: 30,
    title: 'Pendidikan Anak',
    recipient: 'Raka Santoso • Mandiri',
  },
  {
    id: 'business',
    share: 20,
    title: 'Modal Usaha',
    recipient: 'Koperasi Makmur • BCA',
  },
] as const;

function buildSparklinePoints(
  series: HistoricalRatePoint[],
  width = 104,
  height = 28
): string {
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
  initialUser,
}: LandingExperienceProps) {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const topBeamScaleX = useSpring(scrollYProgress, {
    stiffness: 130,
    damping: 28,
    mass: 0.3,
  });

  const [quotes, setQuotes] = useState(initialQuotes);
  const [integrity, setIntegrity] = useState(initialIntegrity);
  const [selectedCorridor, setSelectedCorridor] = useState<FxCurrencyCode>('USD');
  const [sliderAmount, setSliderAmount] = useState<number>(1000);
  const [highlightedSplitId, setHighlightedSplitId] = useState<string>('essential');

  // Async UI states (R-27: Loading, Empty/Fallback, Error)
  const [loadingRates, setLoadingRates] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [checkingLedger, setCheckingLedger] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  const handleSelectCorridor = useCallback((code: FxCurrencyCode) => {
    setSelectedCorridor(code);
    setSliderAmount(CORRIDOR_META[code].defaultAmount);
  }, []);

  const corridorConfig = CORRIDOR_META[selectedCorridor];
  const currentMidRate = quotes[selectedCorridor]?.mid_market_rate ?? 18407;

  // Auth-aware destination for "Mulai Transaksi"
  const dashboardTarget = `/dashboard?corridor=${selectedCorridor}`;
  const startTransactionHref = initialUser
    ? dashboardTarget
    : `/login?next=${encodeURIComponent(dashboardTarget)}`;

  const xrayMetrics = useMemo(() => {
    const grossIdr = Math.floor(sliderAmount * currentMidRate);
    const bankLossIdr = Math.round(grossIdr * 0.06);
    const bankNetIdr = Math.max(0, grossIdr - bankLossIdr);

    const rawAllocations = FAMILY_SPLIT_ACCOUNTS.map((acc) =>
      Math.floor((grossIdr * acc.share) / 100)
    );
    const sumRaw = rawAllocations.reduce((a, b) => a + b, 0);
    rawAllocations[0] += grossIdr - sumRaw;

    return {
      grossIdr,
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

  const refreshLedgerHealth = async () => {
    setCheckingLedger(true);
    setLedgerError(null);
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      if (!res.ok || !data.ok || !data.ledger_integrity) {
        throw new Error('Pemeriksaan integritas gagal dimuat.');
      }
      setIntegrity(data.ledger_integrity);
    } catch (err) {
      setLedgerError(
        err instanceof Error ? err.message : 'Gagal memeriksa status buku besar.'
      );
    } finally {
      setCheckingLedger(false);
    }
  };

  const revealMotion = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 28 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: '-80px' },
        transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Subtle Top Scroll Choreography Progress Line */}
      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          style={{ scaleX: topBeamScaleX, transformOrigin: 'left' }}
          className="fixed top-0 right-0 left-0 z-50 h-[2px] bg-[var(--ku-accent-solid)]"
        />
      )}

      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-[var(--ku-accent-solid)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-[var(--ku-accent-on-solid)]"
      >
        Lewati ke konten utama
      </a>

      <LandingNavbar
        user={initialUser}
        startTransactionHref={startTransactionHref}
      />

      <main
        id="konten-utama"
        className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 sm:px-6"
      >
        {/* ====================================================================
            SECTION 1: SPATIAL 3D CURRENCY PARTICLE HERO (Scrolls FX -> Rp)
           ==================================================================== */}
        <ParticleHeroStage
          quotes={quotes}
          selectedCorridor={selectedCorridor}
          onSelectCorridor={handleSelectCorridor}
          startTransactionHref={startTransactionHref}
          isAuthenticated={Boolean(initialUser)}
        />

        {/* ====================================================================
            SECTION 2: CLEAN INTERACTIVE HIDDEN FEE X-RAY SLIDER
           ==================================================================== */}
        <motion.section
          id="simulasi-xray"
          {...revealMotion}
          aria-labelledby="xray-heading"
          className="mt-16 scroll-mt-24 sm:mt-24"
        >
          <div className="obsidian-surface rounded-2xl p-6 sm:p-8 lg:p-10">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <p className="font-mono text-xs font-semibold tracking-wider text-[var(--ku-accent-text)] uppercase">
                  Hidden Fee X-Ray
                </p>
                <h2
                  id="xray-heading"
                  className="mt-1 text-2xl font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-3xl"
                >
                  Bedah Potongan Kurs Tersembunyi
                </h2>
              </div>

              <div
                role="group"
                aria-label="Pilih koridor mata uang simulasi"
                className="flex flex-wrap gap-1.5"
              >
                {FX_CURRENCY_CODES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleSelectCorridor(code)}
                    className={`min-h-[44px] min-w-[48px] rounded-xl border px-3 font-mono text-xs font-bold transition-colors ${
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

            {/* Interactive Slider Row */}
            <div className="mt-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor="xray-amount-slider"
                  className="text-sm font-semibold text-[var(--ku-text-secondary)]"
                >
                  Nominal Kiriman ({corridorConfig.name})
                </label>
                <output
                  htmlFor="xray-amount-slider"
                  className="font-mono text-2xl font-extrabold tabular-nums text-[var(--ku-text-primary)] sm:text-3xl"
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
                className="ku-slider mt-4 w-full"
              />
            </div>

            {/* Clean Visual Comparison */}
            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] p-5">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--ku-accent-text)]">
                  <span>KirimUtuh P2P</span>
                  <span className="font-mono">0% Spread</span>
                </div>
                <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[var(--ku-text-primary)] sm:text-3xl">
                  Rp {xrayMetrics.grossIdr.toLocaleString('id-ID')}
                </p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--ku-bg-subtle)]">
                  <div className="h-full w-full bg-[var(--ku-accent-solid)]" />
                </div>
                <p className="mt-2 font-mono text-xs font-semibold text-[var(--ku-accent-text)]">
                  Hemat +Rp {xrayMetrics.savedIdr.toLocaleString('id-ID')} untuk keluarga
                </p>
              </div>

              <div className="rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-5">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--ku-text-muted)]">
                  <span>Bank Konvensional</span>
                  <span className="font-mono text-[var(--ku-danger-text)]">~6% Potongan</span>
                </div>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--ku-text-secondary)] sm:text-3xl">
                  Rp {xrayMetrics.bankNetIdr.toLocaleString('id-ID')}
                </p>
                <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[var(--ku-bg-elevated)]">
                  <div className="h-full w-[94%] bg-[var(--ku-text-muted)]/60" />
                  <div className="h-full w-[6%] bg-[var(--ku-danger-text)]" />
                </div>
                <p className="mt-2 font-mono text-xs text-[var(--ku-danger-text)]">
                  Hilang -Rp {xrayMetrics.bankLossIdr.toLocaleString('id-ID')} (spread + SWIFT)
                </p>
              </div>
            </div>
          </div>
        </motion.section>

        {/* ====================================================================
            SECTION 3: VISUAL 50 / 30 / 20 AUTO-SPLIT FLOW (Minimal Copy)
           ==================================================================== */}
        <motion.section
          id="auto-split"
          {...revealMotion}
          aria-labelledby="autosplit-heading"
          className="mt-20 scroll-mt-24 sm:mt-28"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="font-mono text-xs font-semibold tracking-wider text-[var(--ku-cyan-text)] uppercase">
                Smart Purpose Auto-Split
              </p>
              <h2
                id="autosplit-heading"
                className="mt-1 text-2xl font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-3xl"
              >
                Satu Kiriman, Tiga Pos Rekening Sekaligus
              </h2>
            </div>

            <p className="font-mono text-xs text-[var(--ku-text-muted)]">
              Total dibagi: Rp {xrayMetrics.grossIdr.toLocaleString('id-ID')}
            </p>
          </div>

          {/* Proportional Energy Split Bar */}
          <div
            aria-label="Proporsi pembagian 50 persen kebutuhan pokok, 30 persen pendidikan, 20 persen modal usaha"
            className="mt-6 flex h-3 w-full overflow-hidden rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]"
          >
            <div className="h-full w-1/2 bg-[var(--ku-accent-solid)]" />
            <div className="h-full w-[30%] bg-[var(--ku-cyan-text)]" />
            <div className="h-full w-1/5 bg-[var(--ku-indigo-solid)]" />
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {xrayMetrics.allocations.map((pos, index) => {
              const isFocused = highlightedSplitId === pos.id;
              const dotClass =
                index === 0
                  ? 'bg-[var(--ku-accent-solid)]'
                  : index === 1
                    ? 'bg-[var(--ku-cyan-text)]'
                    : 'bg-[var(--ku-indigo-solid)]';

              return (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => setHighlightedSplitId(pos.id)}
                  onMouseEnter={() => setHighlightedSplitId(pos.id)}
                  aria-pressed={isFocused}
                  className={`obsidian-surface flex min-h-[140px] flex-col justify-between rounded-2xl p-5 text-left transition-colors ${
                    isFocused
                      ? 'border-[var(--ku-border-strong)] bg-[var(--ku-bg-subtle)]'
                      : 'hover:border-[var(--ku-border-strong)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[var(--ku-accent-text)]">
                        {pos.share}% POS ALOKASI
                      </span>
                      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
                    </div>
                    <h3 className="mt-2 text-base font-bold text-[var(--ku-text-primary)]">
                      {pos.title}
                    </h3>
                    <p className="mt-0.5 font-mono text-xs text-[var(--ku-text-muted)]">
                      {pos.recipient}
                    </p>
                  </div>

                  <p className="mt-5 font-mono text-xl font-extrabold tabular-nums text-[var(--ku-text-primary)]">
                    Rp {pos.rupiah.toLocaleString('id-ID')}
                  </p>
                </button>
              );
            })}
          </div>
        </motion.section>

        {/* ====================================================================
            SECTION 4: COMPACT LIVE KURS STRIP & CLOSING CTA
           ==================================================================== */}
        <motion.section
          id="live-kurs"
          {...revealMotion}
          aria-labelledby="live-kurs-heading"
          className="mt-20 scroll-mt-24 sm:mt-28"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-xs font-semibold tracking-wider text-[var(--ku-indigo-text)] uppercase">
                Frankfurter API v2 ({quotes[selectedCorridor]?.rate_date})
              </p>
              <h2
                id="live-kurs-heading"
                className="mt-1 text-2xl font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-3xl"
              >
                Kurs Tengah Live 6 Koridor
              </h2>
            </div>

            <button
              type="button"
              onClick={refreshRates}
              disabled={loadingRates}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-4 text-xs font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)] disabled:opacity-60"
            >
              {loadingRates ? 'Menyegarkan...' : 'Segarkan Kurs'}
            </button>
          </div>

          {ratesError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-[var(--ku-danger-text)]/35 bg-[var(--ku-danger-soft)] px-4 py-3 text-xs font-medium text-[var(--ku-danger-text)]"
            >
              {ratesError}
            </div>
          )}

          {Object.keys(quotes ?? {}).length === 0 ? (
            <div className="obsidian-surface mt-6 rounded-2xl p-6 text-center text-xs text-[var(--ku-text-muted)]">
              Data koridor kurs belum tersedia.
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FX_CURRENCY_CODES.map((code) => {
                const q = quotes[code];
                const active = selectedCorridor === code;
                const sparkPoints = buildSparklinePoints(q?.historical_series ?? []);

                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleSelectCorridor(code)}
                    className={`obsidian-surface flex min-h-[76px] items-center justify-between gap-3 rounded-2xl px-5 py-4 text-left transition-colors ${
                      active
                        ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)]'
                        : 'hover:border-[var(--ku-border-strong)]'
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
                      width="92"
                      height="28"
                      viewBox="0 0 104 28"
                      className="shrink-0"
                    >
                      <polyline
                        fill="none"
                        stroke="var(--ku-accent-text)"
                        strokeWidth="1.8"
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
                      <p className="font-mono text-[10px] font-semibold text-[var(--ku-accent-text)]">
                        0% Spread
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Closing Neo-Bank Action Banner (2nd of max 2 .liquid-glass elements on page per R-10) */}
          <div className="liquid-glass mt-12 flex flex-col items-start justify-between gap-6 rounded-2xl p-6 sm:flex-row sm:items-center sm:p-8">
            <div>
              <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[var(--ku-accent-text)]">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[var(--ku-accent-solid)]"
                />
                <span>
                  {integrity.healthy
                    ? `Escrow ACID Valid • ${integrity.stats.active_order_book_entries} Antrean P2P Aktif`
                    : 'Pemeriksaan Buku Besar Diperlukan'}
                </span>
              </div>

              <h3 className="mt-2 text-xl font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-2xl">
                Siap Tukar Valas Tanpa Potongan Tersembunyi?
              </h3>

              {ledgerError && (
                <p role="alert" className="mt-1 text-xs text-[var(--ku-danger-text)]">
                  {ledgerError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={refreshLedgerHealth}
                disabled={checkingLedger}
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-4 text-xs font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)] disabled:opacity-60"
              >
                {checkingLedger ? 'Memeriksa...' : 'Cek Integritas Escrow'}
              </button>

              {!initialUser && (
                <Link
                  href={`/register?next=${encodeURIComponent(dashboardTarget)}`}
                  className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] px-4 text-sm font-bold text-[var(--ku-accent-text)] transition-colors hover:bg-[var(--ku-bg-subtle)]"
                >
                  Daftar Akun
                </Link>
              )}

              <Link
                href={startTransactionHref}
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[var(--ku-accent-solid)] px-5 text-sm font-bold text-[var(--ku-accent-on-solid)] transition-colors hover:bg-[var(--ku-accent-solid-hover)]"
              >
                {initialUser ? 'Buka Ruang Transaksi' : 'Mulai Transaksi'}
              </Link>
            </div>
          </div>
        </motion.section>
      </main>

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
    </div>
  );
}
