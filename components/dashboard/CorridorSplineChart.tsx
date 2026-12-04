'use client';

import type { FxCurrencyCode, HistoricalRatePoint } from '@/lib/types/domain';
import React, { useMemo, useState } from 'react';

interface CorridorSplineChartProps {
  corridor: FxCurrencyCode;
  midMarketRate: number;
  series: HistoricalRatePoint[];
  unitMultiplier: number; // e.g., 1 for rate per 1 unit, or 1000 for sample remittance nominal
}

interface PlotPoint {
  x: number;
  yMid: number;
  yBank: number;
  date: string;
  midValue: number;
  bankValue: number;
}

function buildSmoothSplinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function formatCompactIdr(val: number): string {
  if (val >= 1_000_000) {
    return `Rp ${(val / 1_000_000).toFixed(2)} Jt`;
  }
  if (val >= 1_000) {
    return `Rp ${(val / 1_000).toFixed(1)} Rb`;
  }
  return `Rp ${val.toFixed(0)}`;
}

export function CorridorSplineChart({
  corridor,
  midMarketRate,
  series,
  unitMultiplier,
}: CorridorSplineChartProps) {
  const width = 860;
  const height = 270;
  const padLeft = 18;
  const padRight = 88;
  const padTop = 26;
  const padBottom = 34;

  const effectiveSeries = useMemo<HistoricalRatePoint[]>(() => {
    if (series && series.length >= 3) {
      return series;
    }
    const today = new Date().toISOString().slice(0, 10);
    return [
      { date: today, rate: midMarketRate * 0.996 },
      { date: today, rate: midMarketRate * 0.999 },
      { date: today, rate: midMarketRate },
    ];
  }, [series, midMarketRate]);

  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.max(0, effectiveSeries.length - 2)
  );

  const safeIndex = Math.min(Math.max(0, activeIndex), effectiveSeries.length - 1);

  const { plotPoints, minVal, maxVal, midPath, midAreaPath, bankPath } = useMemo(() => {
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const rawMid = effectiveSeries.map((pt) => pt.rate * unitMultiplier);
    const rawBank = rawMid.map((v) => v * 0.94); // 6% traditional bank spread + wire deduction

    const allVals = [...rawMid, ...rawBank];
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const padding = (rawMax - rawMin) * 0.16 || rawMax * 0.02 || 1;
    const computedMin = rawMin - padding;
    const computedMax = rawMax + padding;
    const span = computedMax - computedMin || 1;

    const pts: PlotPoint[] = effectiveSeries.map((pt, i) => {
      const x =
        padLeft +
        (effectiveSeries.length === 1
          ? plotW / 2
          : (i / (effectiveSeries.length - 1)) * plotW);
      const midValue = pt.rate * unitMultiplier;
      const bankValue = midValue * 0.94;
      const yMid = padTop + plotH - ((midValue - computedMin) / span) * plotH;
      const yBank = padTop + plotH - ((bankValue - computedMin) / span) * plotH;
      return { x, yMid, yBank, date: pt.date, midValue, bankValue };
    });

    const mPath = buildSmoothSplinePath(pts.map((p) => ({ x: p.x, y: p.yMid })));
    const bPath = buildSmoothSplinePath(pts.map((p) => ({ x: p.x, y: p.yBank })));
    const baselineY = padTop + plotH;
    const area =
      pts.length > 1
        ? `${mPath} L ${pts[pts.length - 1].x.toFixed(2)} ${baselineY} L ${pts[0].x.toFixed(2)} ${baselineY} Z`
        : '';

    return {
      plotPoints: pts,
      minVal: computedMin,
      maxVal: computedMax,
      midPath: mPath,
      midAreaPath: area,
      bankPath: bPath,
    };
  }, [effectiveSeries, unitMultiplier]);

  const activePoint = plotPoints[safeIndex] ?? plotPoints[0];
  const midTick = (minVal + maxVal) / 2;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    plotPoints.forEach((pt, idx) => {
      const dist = Math.abs(pt.x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    setActiveIndex(bestIdx);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(plotPoints.length - 1, prev + 1));
    }
  };

  // Position tooltip left of point if near right edge
  const tooltipLeftPct = activePoint ? (activePoint.x / width) * 100 : 50;
  const flipLeft = tooltipLeftPct > 68;

  return (
    <div className="relative mt-4 select-none">
      {/* Accessible textual summary for assistive tech (Modern Web Guidance visual-effects.md) */}
      <dl className="sr-only">
        <dt>Tanggal terpilih</dt>
        <dd>{activePoint?.date}</dd>
        <dt>Nilai KirimUtuh 0% Spread</dt>
        <dd>Rp {Math.round(activePoint?.midValue ?? 0).toLocaleString('id-ID')}</dd>
        <dt>Estimasi Bank Konvensional</dt>
        <dd>Rp {Math.round(activePoint?.bankValue ?? 0).toLocaleString('id-ID')}</dd>
      </dl>

      <div
        tabIndex={0}
        role="group"
        aria-label={`Grafik perbandingan nilai tukar ${corridor} ke IDR. Gunakan tombol panah kiri dan kanan untuk memeriksa tiap tanggal.`}
        onKeyDown={handleKeyDown}
        className="relative rounded-xl p-1"
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          onPointerMove={handlePointerMove}
          className="h-[230px] w-full overflow-visible sm:h-[270px]"
        >
          <defs>
            <linearGradient id="kuCyberAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.34" />
              <stop offset="58%" stopColor="#6366f1" stopOpacity="0.11" />
              <stop offset="100%" stopColor="#05070b" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="kuCyberStrokeGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="50%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>

          {/* Horizontal Subtle Reference Grid Lines + Right Y-Axis Labels */}
          {[
            { y: padTop + 14, label: formatCompactIdr(maxVal) },
            { y: height / 2, label: formatCompactIdr(midTick) },
            { y: height - padBottom - 8, label: formatCompactIdr(minVal) },
          ].map((row, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={row.y}
                x2={width - padRight}
                y2={row.y}
                stroke="var(--ku-border)"
                strokeWidth="1"
              />
              <text
                x={width - padRight + 10}
                y={row.y + 4}
                fill="var(--ku-text-muted)"
                fontSize="11"
                fontFamily="var(--font-mono)"
              >
                {row.label}
              </text>
            </g>
          ))}

          {/* Secondary Muted Curve: Traditional Bank (~6% lower effective value) */}
          <path
            d={bankPath}
            fill="none"
            stroke="var(--ku-text-muted)"
            strokeOpacity="0.35"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Primary Glowing Area + Smooth Indigo/Electric Blue/Cyan Curve: KirimUtuh 0% Mid-Market */}
          {midAreaPath && <path d={midAreaPath} fill="url(#kuCyberAreaGrad)" />}
          <path
            d={midPath}
            fill="none"
            stroke="url(#kuCyberStrokeGrad)"
            strokeWidth="2.6"
            strokeLinecap="round"
            style={{ filter: 'drop-shadow(0 0 8px rgba(59, 130, 246, 0.45))' }}
          />

          {/* Active Crosshair Vertical Dashed Line + Points */}
          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                y1={activePoint.yMid}
                x2={activePoint.x}
                y2={height - padBottom}
                stroke="#3b82f6"
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.yBank}
                r="4"
                fill="var(--ku-bg-elevated)"
                stroke="var(--ku-text-muted)"
                strokeWidth="2"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.yMid}
                r="5.5"
                fill="#06b6d4"
                stroke="var(--ku-bg)"
                strokeWidth="2"
              />
            </g>
          )}

          {/* Start & End Date Labels on X-Axis */}
          {plotPoints.length > 0 && (
            <>
              <text
                x={padLeft}
                y={height - 8}
                fill="var(--ku-text-muted)"
                fontSize="11"
                fontFamily="var(--font-mono)"
              >
                {plotPoints[0].date}
              </text>
              <text
                x={width - padRight}
                y={height - 8}
                textAnchor="end"
                fill="var(--ku-text-muted)"
                fontSize="11"
                fontFamily="var(--font-mono)"
              >
                {plotPoints[plotPoints.length - 1].date}
              </text>
            </>
          )}
        </svg>

        {/* Floating Tooltip Card Matching Reference Screenshot */}
        {activePoint && (
          <div
            style={{
              left: flipLeft
                ? `calc(${tooltipLeftPct}% - 196px)`
                : `calc(${tooltipLeftPct}% + 12px)`,
              top: '14px',
            }}
            className="pointer-events-none absolute z-10 w-48 rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-bg-elevated)]/95 p-3 text-xs shadow-xl backdrop-blur-md"
          >
            <p className="font-mono text-[11px] font-bold text-[var(--ku-text-primary)]">
              {activePoint.date}
            </p>
            <div className="mt-1.5 space-y-1 font-mono text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[var(--ku-text-secondary)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--ku-cyan-text)]" />
                  KirimUtuh
                </span>
                <span className="font-semibold text-[var(--ku-text-primary)]">
                  Rp{' '}
                  {activePoint.midValue.toLocaleString('id-ID', {
                    maximumFractionDigits: unitMultiplier === 1 && corridor === 'JPY' ? 2 : 0,
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[var(--ku-text-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--ku-text-muted)]" />
                  Bank (~6%)
                </span>
                <span className="text-[var(--ku-text-muted)]">
                  Rp{' '}
                  {activePoint.bankValue.toLocaleString('id-ID', {
                    maximumFractionDigits: unitMultiplier === 1 && corridor === 'JPY' ? 2 : 0,
                  })}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
