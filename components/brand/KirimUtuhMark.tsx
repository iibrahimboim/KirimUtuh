import React from 'react';

interface KirimUtuhMarkProps {
  compact?: boolean;
}

/**
 * Brand logo emblem (`public/logo_KirimUtuh.png`) + wordmark (R-04, R-23).
 * Renders the user-supplied transparent emblem directly without any wrapper box or SVG icon.
 */
export function KirimUtuhMark({ compact = false }: KirimUtuhMarkProps) {
  return (
    <span className="group inline-flex items-center gap-2.5 select-none">
      <img
        src="/logo_KirimUtuh.png"
        alt={compact ? 'KirimUtuh' : ''}
        width={36}
        height={36}
        loading="eager"
        decoding="async"
        className="h-9 w-9 shrink-0 object-contain transition-transform duration-500 ease-out group-hover:rotate-180"
      />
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
