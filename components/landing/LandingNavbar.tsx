'use client';

import { KirimUtuhMark } from '@/components/brand/KirimUtuhMark';
import { toggleThemeSmoothly } from '@/lib/ui/theme-transition';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import React, { useEffect, useState } from 'react';

const NAV_LINKS = [
  { href: '/#simulasi-xray', label: 'Simulasi X-Ray' },
  { href: '/#auto-split', label: 'Auto-Split' },
  { href: '/#live-kurs', label: 'Kurs Live' },
  { href: '/docs', label: 'Dokumentasi' },
];

export interface LandingSessionUser {
  fullName: string;
  email: string;
}

interface LandingNavbarProps {
  user: LandingSessionUser | null;
  startTransactionHref: string;
}

export function LandingNavbar({
  user,
  startTransactionHref,
}: LandingNavbarProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const isDark = !mounted || resolvedTheme !== 'light';
  const initials = user
    ? user.fullName
        .split(' ')
        .filter(Boolean)
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase() || 'KU'
    : null;

  return (
    <header className="sticky top-3 z-40 mx-auto w-full max-w-6xl px-4 sm:px-6">
      <nav
        aria-label="Navigasi utama KirimUtuh"
        className="liquid-glass rounded-2xl px-4 py-2.5 sm:px-5"
      >
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center rounded-lg px-1"
          >
            <KirimUtuhMark />
          </Link>

          <div className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex min-h-[44px] items-center rounded-lg px-3.5 text-sm font-medium text-[var(--ku-text-secondary)] transition-colors hover:bg-[var(--ku-bg-subtle)] hover:text-[var(--ku-text-primary)]"
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => toggleThemeSmoothly(isDark ? 'light' : 'dark', setTheme, e)}
              aria-label={isDark ? 'Aktifkan tema terang' : 'Aktifkan tema gelap Obsidian'}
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

            {user ? (
              <Link
                href={startTransactionHref}
                className="hidden min-h-[44px] items-center gap-2.5 rounded-lg bg-[var(--ku-accent-solid)] px-4 text-sm font-semibold text-[var(--ku-accent-on-solid)] transition-colors hover:bg-[var(--ku-accent-solid-hover)] sm:inline-flex"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/20 font-mono text-xs font-bold">
                  {initials}
                </span>
                <span>Buka Dashboard</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden min-h-[44px] items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 text-sm font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)] sm:inline-flex"
                >
                  Masuk
                </Link>

                <Link
                  href={startTransactionHref}
                  className="hidden min-h-[44px] items-center justify-center rounded-lg bg-[var(--ku-accent-solid)] px-4 text-sm font-semibold text-[var(--ku-accent-on-solid)] transition-colors hover:bg-[var(--ku-accent-solid-hover)] active:scale-[0.99] sm:inline-flex"
                >
                  Mulai Transaksi
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-panel"
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-primary)] md:hidden"
            >
              {mobileMenuOpen ? (
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
                </svg>
              ) : (
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div
            id="mobile-nav-panel"
            className="mt-3 border-t border-[var(--ku-border)] pt-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-[var(--ku-text-secondary)] hover:bg-[var(--ku-bg-subtle)] hover:text-[var(--ku-text-primary)]"
                >
                  {link.label}
                </Link>
              ))}

              {user ? (
                <Link
                  href={startTransactionHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--ku-accent-solid)] px-4 text-sm font-semibold text-[var(--ku-accent-on-solid)]"
                >
                  Buka Dashboard ({user.fullName.split(' ')[0]})
                </Link>
              ) : (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-sm font-semibold text-[var(--ku-text-primary)] hover:border-[var(--ku-border-strong)]"
                  >
                    Masuk
                  </Link>
                  <Link
                    href={startTransactionHref}
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--ku-accent-solid)] px-3 text-sm font-semibold text-[var(--ku-accent-on-solid)] hover:bg-[var(--ku-accent-solid-hover)]"
                  >
                    Mulai Transaksi
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </nav>
    </header>
  );
}
