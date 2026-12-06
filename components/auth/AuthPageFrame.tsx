'use client';

import { KirimUtuhMark } from '@/components/brand/KirimUtuhMark';
import { toggleThemeSmoothly } from '@/lib/ui/theme-transition';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import React, { useEffect, useState } from 'react';

interface AuthPageFrameProps {
  children: React.ReactNode;
}

export function AuthPageFrame({ children }: AuthPageFrameProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = !mounted || resolvedTheme !== 'light';

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[var(--ku-bg)] text-[var(--ku-text-primary)]">
      {/* Subtle Cyber Blue / Electric Indigo ambient glow behind focal auth card */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 18%, rgba(59, 130, 246, 0.16), transparent 45%), radial-gradient(circle at 78% 72%, rgba(99, 102, 241, 0.14), transparent 42%)',
        }}
      />

      <header className="relative z-10 border-b border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]/90">
        <nav
          aria-label="Navigasi halaman autentikasi"
          className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6"
        >
          <Link href="/" className="inline-flex min-h-[44px] items-center rounded-lg px-1">
            <KirimUtuhMark />
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/docs"
              className="hidden min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-[var(--ku-text-secondary)] transition-colors hover:bg-[var(--ku-bg-subtle)] hover:text-[var(--ku-text-primary)] sm:inline-flex"
            >
              Dokumentasi
            </Link>

            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 text-xs font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)] sm:text-sm"
            >
              Beranda
            </Link>

            <button
              type="button"
              onClick={(e) => toggleThemeSmoothly(isDark ? 'light' : 'dark', setTheme, e)}
              aria-label={isDark ? 'Ubah ke tema terang' : 'Ubah ke tema gelap Obsidian'}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)]"
            >
              {isDark ? (
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" strokeLinecap="round" />
                </svg>
              ) : (
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
          </div>
        </nav>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>

      <footer className="relative z-10 border-t border-[var(--ku-border)] py-4 text-center text-xs text-[var(--ku-text-muted)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span>KirimUtuh P2P Remittance &amp; Smart Purpose Auto-Split</span>
          <span className="font-mono text-[11px]">Proteksi Escrow ACID &amp; PIN 6 Digit</span>
        </div>
      </footer>
    </div>
  );
}
