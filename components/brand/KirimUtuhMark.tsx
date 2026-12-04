import React from 'react';

interface KirimUtuhMarkProps {
  compact?: boolean;
}

/**
 * Custom geometric interlocking currency-swap emblem + wordmark (R-04, R-23).
 * Rotates 180deg only on group hover/focus (< 500ms, never infinite >5s per R-39).
 */
export function KirimUtuhMark({ compact = false }: KirimUtuhMarkProps) {
  return (
    <span className="group inline-flex items-center gap-2.5 select-none">
      <span
        aria-hidden="true"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)] transition-transform duration-500 ease-out group-hover:rotate-180"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M4.5 9.5H17.5L13.75 5.75"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M19.5 14.5H6.5L10.25 18.25"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="1.75" fill="currentColor" />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-base font-bold tracking-tight text-[var(--ku-text-primary)]">
            Kirim<span className="text-[var(--ku-accent-text)]">Utuh</span>
          </span>
          <span className="mt-0.5 font-mono text-[10px] font-medium text-[var(--ku-text-muted)]">
            0% SPREAD P2P
          </span>
        </span>
      )}
    </span>
  );
}
