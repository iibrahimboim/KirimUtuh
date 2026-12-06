'use client';

import {
  CurrencyParticleField,
  type ParticleGlyph,
} from '@/components/landing/CurrencyParticleField';
import type { ExchangeRateQuote, FxCurrencyCode } from '@/lib/types/domain';
import { FX_CURRENCY_CODES } from '@/lib/types/domain';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Link from 'next/link';
import React, { useEffect, useMemo, useRef, useState } from 'react';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

const PARTICLE_GLYPHS: Array<{
  code: FxCurrencyCode;
  glyph: string;
  shortLabel: string;
}> = [
  { code: 'USD', glyph: '$', shortLabel: '$ USD' },
  { code: 'JPY', glyph: '¥', shortLabel: '¥ JPY' },
  { code: 'SAR', glyph: '﷼', shortLabel: '﷼ SAR' },
  { code: 'SGD', glyph: 'S$', shortLabel: 'S$ SGD' },
  { code: 'MYR', glyph: 'RM', shortLabel: 'RM MYR' },
  { code: 'EUR', glyph: '€', shortLabel: '€ EUR' },
];

const DESTINATION_GLYPH: ParticleGlyph = {
  id: 'IDR',
  text: 'Rp',
};

interface ParticleHeroStageProps {
  quotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  selectedCorridor: FxCurrencyCode;
  onSelectCorridor: (code: FxCurrencyCode) => void;
  startTransactionHref: string;
  isAuthenticated: boolean;
}

export function ParticleHeroStage({
  quotes,
  selectedCorridor,
  onSelectCorridor,
  startTransactionHref,
  isAuthenticated,
}: ParticleHeroStageProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const copyRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const telemetryPillRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressRef = useRef<number>(0);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [userLockedCorridor, setUserLockedCorridor] = useState(false);
  const [morphSettledToIdr, setMorphSettledToIdr] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = (matches: boolean) => {
      setPrefersReducedMotion(matches);
      if (matches) {
        setIsPaused(true);
      }
    };
    apply(media.matches);
    const onChange = (e: MediaQueryListEvent) => apply(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  // Gentle auto-cycle across the 6 FX currency particle symbols until user picks one or pauses
  useEffect(() => {
    if (isPaused || userLockedCorridor || prefersReducedMotion) {
      return;
    }
    const timer = window.setInterval(() => {
      const idx = FX_CURRENCY_CODES.indexOf(selectedCorridor);
      const nextCode = FX_CURRENCY_CODES[(idx + 1) % FX_CURRENCY_CODES.length];
      onSelectCorridor(nextCode);
    }, 4400);

    return () => window.clearInterval(timer); 
  }, [isPaused, userLockedCorridor, prefersReducedMotion, selectedCorridor, onSelectCorridor]);

  // GSAP ScrollTrigger scrub + gsap.quickTo pointer parallax inside scoped matchMedia
  useGSAP(
    () => {
      const section = sectionRef.current;
      if (!section) return;

      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const tl = gsap.timeline({
          scrollTrigger: {
            id: 'hero-particle-scrub',
            trigger: section,
            start: 'top top',
            end: 'bottom bottom',
            scrub: 0.55,
            refreshPriority: 2,
            onUpdate: (self) => {
              scrollProgressRef.current = self.progress;
              const settled = self.progress > 0.52;
              setMorphSettledToIdr((prev) => (prev === settled ? prev : settled));
            },
          },
        });

        if (copyRef.current) {
          tl.to(copyRef.current, { y: -24, ease: 'none' }, 0);
        }
        if (stageRef.current) {
          tl.to(stageRef.current, { scale: 1.04, duration: 0.65, ease: 'none' }, 0).to(
            stageRef.current,
            { scale: 0.98, duration: 0.35, ease: 'none' },
            0.65
          );
        }
        if (progressFillRef.current) {
          tl.fromTo(
            progressFillRef.current,
            { scaleX: 0.06 },
            { scaleX: 1, duration: 1, ease: 'none' },
            0
          );
        }

        const pill = telemetryPillRef.current;
        if (!pill) return;

        const xTo = gsap.quickTo(pill, 'x', { duration: 0.45, ease: 'power3.out' });
        const yTo = gsap.quickTo(pill, 'y', { duration: 0.45, ease: 'power3.out' });

        const onPointerMove = (e: PointerEvent) => {
          const rect = section.getBoundingClientRect();
          const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
          const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
          xTo(nx * 4);
          yTo(ny * 4);
        };

        const onPointerLeave = () => {
          xTo(0);
          yTo(0);
        };

        section.addEventListener('pointermove', onPointerMove);
        section.addEventListener('pointerleave', onPointerLeave);

        return () => {
          section.removeEventListener('pointermove', onPointerMove);
          section.removeEventListener('pointerleave', onPointerLeave);
        };
      });

      return () => {
        mm.revert();
      };
    },
    { scope: sectionRef }
  );

  const glyphList: ParticleGlyph[] = useMemo(
    () => PARTICLE_GLYPHS.map((item) => ({ id: item.code, text: item.glyph })),
    []
  );

  const activeRate = quotes[selectedCorridor]?.mid_market_rate ?? 0;

  const handleManualPick = (code: FxCurrencyCode) => {
    setUserLockedCorridor(true);
    onSelectCorridor(code);
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby="hero-heading"
      className="relative min-h-[132svh]"
    >
      <div className="sticky top-16 flex min-h-[calc(100svh-4.5rem)] items-center py-6 sm:py-10">
        {/* Single soft focal radial glow behind 3D particle currency stage (R-13) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
        >
          <div
            className="absolute top-1/2 right-0 h-[460px] w-[460px] -translate-y-1/2 rounded-full opacity-40 blur-3xl sm:h-[560px] sm:w-[560px]"
            style={{
              background:
                'radial-gradient(circle, rgba(59, 130, 246, 0.22) 0%, rgba(99, 102, 241, 0.14) 45%, transparent 72%)',
            }}
          />
        </div>

        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-6">
          {/* LEFT: Spacious, Minimal Editorial Copy */}
          <div ref={copyRef} className="lg:col-span-5 will-change-transform">
            <p className="font-mono text-xs font-semibold tracking-wider text-[var(--ku-accent-text)] uppercase">
              P2P Remittance • 0% Spread
            </p>

            <h1
              id="hero-heading"
              className="mt-3 text-4xl font-extrabold tracking-tight text-[var(--ku-text-primary)] sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]"
            >
              Kirim Valas,{' '}
              <span className="block text-[var(--ku-accent-text)]">
                Utuh Jadi Rupiah.
              </span>
            </h1>

            <p className="mt-4 max-w-md text-base leading-relaxed text-[var(--ku-text-secondary)]">
              Tukar 6 mata uang dunia langsung pada kurs tengah aktual tanpa selisih bank, otomatis terbagi ke rekening keluarga.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href={startTransactionHref}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[var(--ku-accent-solid)] px-6 text-sm font-bold text-[var(--ku-accent-on-solid)] shadow-sm transition-colors hover:bg-[var(--ku-accent-solid-hover)] active:scale-[0.99]"
              >
                {isAuthenticated ? 'Buka Ruang Transaksi' : 'Mulai Transaksi'}
              </Link>

              <a
                href="#simulasi-xray"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-5 text-sm font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)]"
              >
                Simulasi Kurs
              </a>
            </div>

            {/* Live Selected Corridor Telemetry Pill */}
            <div
              ref={telemetryPillRef}
              className="mt-8 inline-flex flex-wrap items-center gap-3 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-4 py-2.5 text-xs will-change-transform"
            >
              <span className="font-mono font-bold text-[var(--ku-text-primary)]">
                1 {selectedCorridor} = Rp{' '}
                {activeRate.toLocaleString('id-ID', {
                  maximumFractionDigits: selectedCorridor === 'JPY' ? 2 : 0,
                })}
              </span>
              <span aria-hidden="true" className="h-3.5 w-px bg-[var(--ku-border)]" />
              <span className="font-mono font-semibold text-[var(--ku-cyan-text)]">
                {morphSettledToIdr ? 'Konvergensi ke Rp' : 'Gerakkan kursor & scroll'}
              </span>
            </div>
          </div>

          {/* RIGHT: Dominant 3D Currency Particle Stage */}
          <div ref={stageRef} className="relative lg:col-span-7 will-change-transform">
            <div className="relative h-[340px] w-full sm:h-[440px] lg:h-[500px]">
              <CurrencyParticleField
                glyphs={glyphList}
                activeId={selectedCorridor}
                destinationGlyph={DESTINATION_GLYPH}
                scrollProgressRef={scrollProgressRef}
                paused={isPaused}
                className="h-full w-full"
              />

              {/* Top-Right Accessible Pause/Play Control (R-39: >= 44px tap target) */}
              <div className="absolute top-2 right-2 z-10 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPaused((prev) => !prev)}
                  aria-pressed={isPaused}
                  aria-label={
                    isPaused
                      ? 'Putar kembali animasi partikel 3D'
                      : 'Jeda animasi partikel 3D'
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]/90 px-3.5 font-mono text-xs font-semibold text-[var(--ku-text-secondary)] transition-colors hover:border-[var(--ku-border-strong)] hover:text-[var(--ku-text-primary)]"
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      isPaused ? 'bg-[var(--ku-text-muted)]' : 'bg-[#22d3ee]'
                    }`}
                  />
                  <span>{isPaused ? 'Putar 3D' : 'Jeda 3D'}</span>
                </button>
              </div>
            </div>

            {/* Interactive Currency Symbol Selector + Scroll Morph Bar */}
            <div className="mt-2 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="group"
                aria-label="Pilih simbol mata uang 3D"
                className="flex flex-wrap gap-1.5"
              >
                {PARTICLE_GLYPHS.map((item) => {
                  const active = selectedCorridor === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleManualPick(item.code)}
                      aria-pressed={active}
                      className={`min-h-[44px] rounded-xl border px-3 font-mono text-xs font-bold transition-colors ${
                        active
                          ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                          : 'border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] text-[var(--ku-text-secondary)] hover:border-[var(--ku-border-strong)] hover:text-[var(--ku-text-primary)]'
                      }`}
                    >
                      {item.shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* Scroll Convergence Meter (FX -> Rp) */}
              <div className="hidden items-center gap-2.5 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-3 py-2 font-mono text-[11px] text-[var(--ku-text-muted)] xl:inline-flex">
                <span className="font-bold text-[var(--ku-accent-text)]">{selectedCorridor}</span>
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--ku-bg-subtle)]">
                  <div
                    ref={progressFillRef}
                    className="h-full w-full origin-left bg-[var(--ku-accent-solid)]"
                    style={{ transform: 'scaleX(0.06)' }}
                  />
                </div>
                <span className="font-bold text-[var(--ku-cyan-text)]">Rp</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
