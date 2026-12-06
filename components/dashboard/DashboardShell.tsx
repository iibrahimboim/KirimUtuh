'use client';

import { KirimUtuhMark } from '@/components/brand/KirimUtuhMark';
import { AutoSplitPanel } from '@/components/dashboard/AutoSplitPanel';
import { LedgerReceiptsPanel } from '@/components/dashboard/LedgerReceiptsPanel';
import { NativeModalDialog } from '@/components/dashboard/NativeModalDialog';
import { OverviewPanel } from '@/components/dashboard/OverviewPanel';
import { ProfilePanel } from '@/components/dashboard/ProfilePanel';
import { SwapTerminalPanel } from '@/components/dashboard/SwapTerminalPanel';
import { WalletsPanel } from '@/components/dashboard/WalletsPanel';
import type {
  DashboardBootstrapState,
  DashboardView,
} from '@/components/dashboard/types';
import {
  FX_CURRENCY_CODES,
  type CurrencyCode,
  type FxCurrencyCode,
  type SmartEReceipt,
  type UserRole,
} from '@/lib/types/domain';
import { toggleThemeSmoothly } from '@/lib/ui/theme-transition';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

interface DashboardShellProps {
  initialState: DashboardBootstrapState;
  initialView: DashboardView;
  initialCorridor: FxCurrencyCode;
}

const NAV_ITEMS: Array<{ id: DashboardView; label: string; iconPath: string }> = [
  {
    id: 'overview',
    label: 'Insights',
    iconPath:
      'M4 4h6v6H4V4zm10 0h6v6h-6V4zM4 14h6v6H4v-6zm10 0h6v6h-6v-6z',
  },
  {
    id: 'swap',
    label: 'Kirim & Swap P2P',
    iconPath: 'M4.5 9.5H19.5L15.5 5.5M19.5 14.5H4.5L8.5 18.5',
  },
  {
    id: 'wallets',
    label: 'Dompet Valas',
    iconPath: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zm13 5h2',
  },
  {
    id: 'splits',
    label: 'Auto-Split',
    iconPath: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  },
  {
    id: 'ledger',
    label: 'Buku Besar',
    iconPath: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2m-6 7h6m-6 4h4',
  },
  {
    id: 'profile',
    label: 'Profil Saya',
    iconPath:
      'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  },
];

const ROLE_BADGE_MAP: Record<UserRole, string> = {
  sender: 'Pengirim Valas',
  seeker: 'Pencari Valas',
  beneficiary: 'Keluarga Penerima',
  admin: 'Administrator',
};

const DEMO_PERSONAS = [
  { id: 'sender', name: 'Budi Santoso', roleLabel: 'Pengirim Valas (PMI / Freelancer)', email: 'sender@kirimutuh.id' },
  { id: 'seeker1', name: 'Nadia Putri', roleLabel: 'Pencari Valas (Pelajar S2)', email: 'seeker1@kirimutuh.id' },
  { id: 'seeker2', name: 'Hendra Wijaya', roleLabel: 'Pencari Valas (UMKM & Umrah)', email: 'seeker2@kirimutuh.id' },
  { id: 'beneficiary', name: 'Ibu Siti Aminah', roleLabel: 'Keluarga Penerima (50% Pos Pokok)', email: 'beneficiary@kirimutuh.id' },
  { id: 'admin', name: 'Administrator', roleLabel: 'Pengawas Integritas Sistem', email: 'admin@kirimutuh.id' },
] as const;

export function DashboardShell({
  initialState,
  initialView,
  initialCorridor,
}: DashboardShellProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { resolvedTheme, setTheme } = useTheme();

  const [mounted, setMounted] = useState(false);
  const mainWorkspaceRef = useRef<HTMLElement | null>(null);
  const [formattedDateLabel, setFormattedDateLabel] = useState('SESI AKTIF');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [activeView, setActiveView] = useState<DashboardView>(initialView);
  const [corridor, setCorridor] = useState<FxCurrencyCode>(initialCorridor);
  const [state, setState] = useState<DashboardBootstrapState>(initialState);

  // Order book async filter state
  const [bookFilter, setBookFilter] = useState<'ALL' | FxCurrencyCode>('ALL');
  const [loadingBook, setLoadingBook] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);

  // Native <dialog> modal states
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<SmartEReceipt | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  // Persona switcher & logout states
  const [switchingPersona, setSwitchingPersona] = useState<string | null>(null);
  const [authFeedback, setAuthFeedback] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const label = new Intl.DateTimeFormat('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
        .format(new Date())
        .toUpperCase();
      setFormattedDateLabel(label);
    } catch {
      setFormattedDateLabel('SESI TERVERIFIKASI');
    }
  }, []);

  // GSAP staggered entrance when switching views in /dashboard
  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '.ku-liquid-card',
          { y: 12, autoAlpha: 0.01 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.36,
            stagger: 0.04,
            ease: 'power2.out',
            overwrite: 'auto',
            clearProps: 'transform,opacity,visibility',
            onComplete: () => {
              ScrollTrigger.refresh();
            },
          }
        );
      });

      return () => {
        mm.revert();
      };
    },
    {
      dependencies: [activeView],
      scope: mainWorkspaceRef,
      revertOnUpdate: true,
    }
  );

  // Global Ctrl+K / Cmd+K shortcut for Quick Search Dialog
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const syncUrlParams = useCallback(
    (nextView: DashboardView, nextCorridor: FxCurrencyCode) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextView === 'overview') {
        params.delete('view');
      } else {
        params.set('view', nextView);
      }
      params.set('corridor', nextCorridor);
      const qs = params.toString();
      router.replace(qs ? `/dashboard?${qs}` : '/dashboard', { scroll: false });
    },
    [router, searchParams]
  );

  const handleNavigateView = useCallback(
    (nextView: DashboardView) => {
      setActiveView(nextView);
      setMobileDrawerOpen(false);
      syncUrlParams(nextView, corridor);
    },
    [corridor, syncUrlParams]
  );

  const handleSelectCorridor = useCallback(
    (nextCorridor: FxCurrencyCode) => {
      setCorridor(nextCorridor);
      syncUrlParams(activeView, nextCorridor);
    },
    [activeView, syncUrlParams]
  );

  const reloadAllUserData = useCallback(
    async (currentFilter: 'ALL' | FxCurrencyCode = bookFilter) => {
      const filterParam = currentFilter === 'ALL' ? '' : `?currency=${currentFilter}`;
      const [meRes, walletsRes, ordersRes, splitsRes, ledgerRes, healthRes, ratesRes] =
        await Promise.all([
          fetch('/api/auth/me'),
          fetch('/api/wallets'),
          fetch(`/api/orders${filterParam}`),
          fetch('/api/splits'),
          fetch('/api/ledger'),
          fetch('/api/health'),
          fetch('/api/rates'),
        ]);

      if (meRes.status === 401) {
        window.location.assign('/login?next=%2Fdashboard');
        return;
      }

      const [meJson, walletsJson, ordersJson, splitsJson, ledgerJson, healthJson, ratesJson] =
        await Promise.all([
          meRes.json(),
          walletsRes.json(),
          ordersRes.json(),
          splitsRes.json(),
          ledgerRes.json(),
          healthRes.json(),
          ratesRes.json(),
        ]);

      setState((prev) => ({
        ...prev,
        user: meJson.ok ? meJson.user : prev.user,
        securityLogs: meJson.ok && Array.isArray(meJson.security_logs)
          ? meJson.security_logs
          : prev.securityLogs,
        quotes: ratesJson.ok ? ratesJson.quotes : prev.quotes,
        wallets: walletsJson.ok ? walletsJson.wallets : prev.wallets,
        walletSummary: walletsJson.ok ? walletsJson.summary : prev.walletSummary,
        orderBook: ordersJson.ok ? ordersJson.order_book : prev.orderBook,
        recentMatches: ordersJson.ok ? ordersJson.recent_matches : prev.recentMatches,
        myOrders: ordersJson.ok && ordersJson.my_orders ? ordersJson.my_orders : prev.myOrders,
        splitRules: splitsJson.ok ? splitsJson.rules : prev.splitRules,
        splitDistributions: splitsJson.ok
          ? splitsJson.recent_distributions
          : prev.splitDistributions,
        ledgerEntries: ledgerJson.ok ? ledgerJson.entries : prev.ledgerEntries,
        cumulativeSavedIdr: ledgerJson.ok
          ? ledgerJson.analytics.cumulative_bank_fees_saved_idr
          : prev.cumulativeSavedIdr,
        completedSettlements: ledgerJson.ok
          ? ledgerJson.analytics.completed_settlements
          : prev.completedSettlements,
        integrity: healthJson.ok ? healthJson.ledger_integrity : prev.integrity,
      }));
    },
    [bookFilter]
  );

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.assign('/login');
    }
  }, []);

  const handleChangeBookFilter = async (nextFilter: 'ALL' | FxCurrencyCode) => {
    setBookFilter(nextFilter);
    setLoadingBook(true);
    setBookError(null);
    try {
      const q = nextFilter === 'ALL' ? '' : `?currency=${nextFilter}`;
      const res = await fetch(`/api/orders${q}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message ?? 'Gagal memuat antrean P2P.');
      }
      setState((prev) => ({
        ...prev,
        orderBook: data.order_book ?? [],
        recentMatches: data.recent_matches ?? prev.recentMatches,
      }));
    } catch (err) {
      setBookError(err instanceof Error ? err.message : 'Gagal memuat Order Book.');
    } finally {
      setLoadingBook(false);
    }
  };

  const handleInspectReceipt = async (receiptNumber: string) => {
    setReceiptModalOpen(true);
    setLoadingReceipt(true);
    setReceiptError(null);
    setActiveReceipt(null);
    try {
      const res = await fetch(`/api/receipts/${encodeURIComponent(receiptNumber)}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setReceiptError(data.message ?? 'Dokumen Smart e-Receipt tidak ditemukan.');
        return;
      }
      setActiveReceipt(data.receipt);
    } catch {
      setReceiptError('Tidak dapat mengambil data Smart e-Receipt dari server.');
    } finally {
      setLoadingReceipt(false);
    }
  };

  const handleSwitchPersona = async (personaId: string) => {
    setSwitchingPersona(personaId);
    setAuthFeedback(null);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona: personaId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthFeedback(data.message ?? 'Gagal berpindah akun demo.');
        return;
      }
      await reloadAllUserData(bookFilter);
      setAccountModalOpen(false);
    } catch {
      setAuthFeedback('Gagal menghubungi server autentikasi.');
    } finally {
      setSwitchingPersona(null);
    }
  };

  const isDark = !mounted || resolvedTheme !== 'light';
  const fullName = state.user?.full_name ?? 'Pengguna';
  const firstName = fullName.trim().split(/\s+/)[0] || 'Pengguna';
  const userInitials = fullName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'KU';
  const roleLabel = state.user?.role ? ROLE_BADGE_MAP[state.user.role] : 'Pengirim Valas';

  const renderNeoBankSidebar = (compact: boolean) => (
    <div className="flex h-full flex-col justify-between gap-3.5">
      <div className="space-y-3.5">
        {/* 1. Brand Logo + Collapse Button */}
        <div className="flex items-center justify-between gap-2 px-1">
          <Link href="/" className="inline-flex min-h-[44px] items-center rounded-lg px-1">
            <KirimUtuhMark compact={compact} />
          </Link>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={compact ? 'Perluas bilah sisi' : 'Ciutkan bilah sisi'}
            className="hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--ku-text-muted)] transition-colors hover:bg-[var(--ku-bg-subtle)] hover:text-[var(--ku-text-primary)] lg:inline-flex"
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {compact ? (
                <path d="M13 17l5-5-5-5M6 17l5-5-5-5" strokeLinecap="round" strokeLinejoin="round" />
              ) : (
                <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" strokeLinecap="round" strokeLinejoin="round" />
              )}
            </svg>
          </button>
        </div>

        {/* 2. Personal Greeting & Moon/Sun Theme Card (NeuroBank Reference Layout) */}
        {compact ? (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => handleNavigateView('profile')}
              aria-label={`Buka profil ${fullName}`}
              title={`Profil ${fullName}`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--ku-border-strong)] font-mono text-xs font-bold text-white"
              style={{
                background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
              }}
            >
              {userInitials}
            </button>

            <button
              type="button"
              onClick={(e) => toggleThemeSmoothly(isDark ? 'light' : 'dark', setTheme, e)}
              aria-label={isDark ? 'Ubah ke tema terang' : 'Ubah ke tema gelap'}
              title={isDark ? 'Tema Terang' : 'Tema Gelap'}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]"
            >
              {isDark ? (
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </div>
        ) : (
          <div className="ku-liquid-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleNavigateView('profile')}
                aria-label={`Buka halaman Profil Saya untuk ${fullName}`}
                className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--ku-border-strong)] font-mono text-xs font-bold text-white shadow-sm transition-transform hover:scale-[1.03]"
                style={{
                  background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
                }}
              >
                <span>{userInitials}</span>
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--ku-bg-elevated)] bg-[#22d3ee]"
                />
              </button>

              {/* Segmented Moon / Sun Theme Capsule (44px accessible touch height) */}
              <button
                type="button"
                role="switch"
                aria-checked={isDark}
                onClick={(e) => toggleThemeSmoothly(isDark ? 'light' : 'dark', setTheme, e)}
                aria-label={isDark ? 'Tema gelap aktif, klik untuk tema terang' : 'Tema terang aktif, klik untuk tema gelap'}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/90 px-1.5"
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                    isDark
                      ? 'bg-[var(--ku-accent-solid)] text-white shadow-sm'
                      : 'text-[var(--ku-text-muted)]'
                  }`}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span
                  aria-hidden="true"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                    !isDark
                      ? 'bg-[var(--ku-accent-solid)] text-white shadow-sm'
                      : 'text-[var(--ku-text-muted)]'
                  }`}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" strokeLinecap="round" />
                  </svg>
                </span>
              </button>
            </div>

            <p className="mt-3 font-mono text-[10px] font-semibold tracking-wider text-[var(--ku-text-muted)]">
              {formattedDateLabel}
            </p>

            <p className="mt-0.5 text-base font-bold leading-snug tracking-tight text-[var(--ku-text-primary)]">
              Selamat datang,
              <span className="block truncate text-[var(--ku-accent-text)]">
                {firstName}!
              </span>
            </p>

            <button
              type="button"
              onClick={() => handleNavigateView('profile')}
              className="mt-3 flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/75 px-3 text-left text-xs transition-colors hover:border-[var(--ku-border-strong)]"
            >
              <span className="truncate font-semibold text-[var(--ku-text-secondary)]">
                {roleLabel}
              </span>
              <span className="shrink-0 font-mono text-[11px] font-bold text-[var(--ku-accent-text)]">
                Profil
              </span>
            </button>
          </div>
        )}

        {/* 3. Vertical Navigation Menu Card */}
        <nav
          aria-label="Menu aplikasi KirimUtuh"
          className={compact ? 'space-y-1' : 'ku-liquid-card space-y-1 p-2'}
        >
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateView(item.id)}
                aria-current={active ? 'page' : undefined}
                title={compact ? item.label : undefined}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                  active
                    ? 'border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] font-semibold text-[var(--ku-text-primary)] shadow-sm'
                    : 'text-[var(--ku-text-secondary)] hover:bg-[var(--ku-bg-subtle)]/65 hover:text-[var(--ku-text-primary)]'
                }`}
              >
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={active ? 'var(--ku-accent-text)' : 'currentColor'}
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="shrink-0"
                >
                  <path d={item.iconPath} />
                </svg>
                {!compact && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}

          <div className="my-1 border-t border-[var(--ku-border)]" />

          <Link
            href="/docs"
            title={compact ? 'Dokumentasi Sistem' : undefined}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-xs font-medium text-[var(--ku-text-secondary)] transition-colors hover:bg-[var(--ku-bg-subtle)]/65 hover:text-[var(--ku-text-primary)]"
          >
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" strokeLinecap="round" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" strokeLinejoin="round" />
            </svg>
            {!compact && <span>Dokumentasi</span>}
          </Link>
        </nav>
      </div>

      {/* 4. Bottom Security / Escrow Guard Card + Logout */}
      <div className="space-y-2">
        {compact ? (
          <button
            type="button"
            onClick={() => handleNavigateView(state.user?.has_pin ? 'swap' : 'profile')}
            aria-label={state.user?.has_pin ? 'Escrow dan PIN Guard aktif' : 'Aktifkan PIN transaksi 6 digit'}
            title={state.user?.has_pin ? 'Escrow & PIN Aktif' : 'Aktifkan PIN 6 Digit'}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl text-white shadow-sm"
            style={{
              background: 'linear-gradient(135deg, #1d4ed8 0%, #3730a3 100%)',
            }}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinejoin="round" />
            </svg>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleNavigateView(state.user?.has_pin ? 'swap' : 'profile')}
            className="flex min-h-[64px] w-full items-center gap-3 rounded-2xl border border-[#60a5fa]/35 p-3.5 text-left text-white shadow-md transition-transform hover:brightness-110 active:scale-[0.99]"
            style={{
              background: 'linear-gradient(135deg, #1d4ed8 0%, #3730a3 100%)',
            }}
          >
            <span
              aria-hidden="true"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinejoin="round" />
                <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-xs font-bold">
                {state.user?.has_pin ? 'Escrow & PIN Aktif' : 'Aktifkan PIN 6 Digit'}
              </strong>
              <span className="block truncate text-[11px] text-white/85">
                {state.user?.has_pin
                  ? 'Siap swap 0% spread sekarang'
                  : 'Kunci wajib sebelum transaksi'}
              </span>
            </span>
          </button>
        )}

        <button
          type="button"
          disabled={loggingOut}
          onClick={handleLogout}
          title={compact ? 'Keluar Akun' : undefined}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/70 px-3 text-xs font-semibold text-[var(--ku-text-secondary)] transition-colors hover:border-[var(--ku-danger-text)]/40 hover:bg-[var(--ku-danger-soft)] hover:text-[var(--ku-danger-text)] disabled:opacity-60"
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {!compact && <span>{loggingOut ? 'Keluar...' : 'Keluar Akun'}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen overflow-x-clip bg-[var(--ku-bg)] text-[var(--ku-text-primary)]">
      {/* Subtle Ambient Oklab Backdrop Lighting Behind Liquid Glass Cards */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 opacity-75"
        style={{
          background:
            'radial-gradient(circle at 20% 16%, rgba(59, 130, 246, 0.15), transparent 38%), radial-gradient(circle at 80% 22%, rgba(99, 102, 241, 0.16), transparent 42%), radial-gradient(circle at 54% 86%, rgba(6, 182, 212, 0.11), transparent 44%)',
        }}
      />

      {/* DESKTOP PERSISTENT NEO-BANK SIDEBAR */}
      <aside
        aria-label="Navigasi samping dashboard"
        className={`relative z-20 hidden shrink-0 border-r border-[var(--ku-border)] bg-[var(--ku-bg)]/90 p-3.5 transition-[width] duration-200 lg:block ${
          sidebarCollapsed ? 'w-[80px]' : 'w-[272px]'
        }`}
      >
        <div data-sidebar-scroll className="sticky top-3.5 h-[calc(100svh-1.75rem)] overflow-y-auto">
          {renderNeoBankSidebar(sidebarCollapsed)}
        </div>
      </aside>

      {/* MAIN CONTENT SHELL */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* TOP UTILITY BAR */}
        <header className="sticky top-0 z-30 border-b border-[var(--ku-border)] bg-[var(--ku-bg)]/90 px-4 py-2.5 backdrop-blur-md sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Buka menu navigasi aplikasi"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] text-[var(--ku-text-primary)] lg:hidden"
              >
                <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
                </svg>
              </button>

              <div>
                <h1 className="text-base font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-lg">
                  {NAV_ITEMS.find((i) => i.id === activeView)?.label ?? 'Dashboard'}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Search Anything Trigger (Cmd+K / Ctrl+K) */}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-3 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]/85 px-3.5 text-xs text-[var(--ku-text-muted)] transition-colors hover:border-[var(--ku-border-strong)] sm:w-60 sm:justify-between"
              >
                <span className="inline-flex items-center gap-2">
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="7" />
                    <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
                  </svg>
                  <span className="hidden sm:inline">Cari modul atau resi...</span>
                </span>
                <kbd className="hidden rounded border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ku-text-secondary)] sm:inline">
                  Ctrl K
                </kbd>
              </button>

              {/* Demo Role Switcher Button for Competition Evaluators */}
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                aria-label="Beralih akun simulasi juri"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]/85 px-3 text-xs font-semibold text-[var(--ku-text-secondary)] transition-colors hover:border-[var(--ku-border-strong)] hover:text-[var(--ku-text-primary)]"
              >
                <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" strokeLinecap="round" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round" />
                </svg>
                <span className="hidden md:inline">Peran Demo</span>
              </button>

              {/* Profile Quick Shortcut */}
              <button
                type="button"
                onClick={() => handleNavigateView('profile')}
                aria-label="Buka Profil Saya"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 text-left transition-colors ${
                  activeView === 'profile'
                    ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)]'
                    : 'border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]/85 hover:border-[var(--ku-border-strong)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold text-white"
                  style={{
                    background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
                  }}
                >
                  {userInitials}
                </span>
                <span className="hidden text-xs leading-tight xl:block">
                  <strong className="block max-w-[120px] truncate font-semibold text-[var(--ku-text-primary)]">
                    {fullName}
                  </strong>
                  <span className="font-mono text-[10px] text-[var(--ku-accent-text)]">
                    {roleLabel}
                  </span>
                </span>
              </button>
            </div>
          </div>
        </header>

        {/* ACTIVE DYNAMIC WORKSPACE VIEW */}
        <main ref={mainWorkspaceRef} className="mx-auto w-full max-w-[1360px] flex-1 p-4 sm:p-6">
          {activeView === 'overview' && (
            <OverviewPanel
              corridor={corridor}
              onSelectCorridor={handleSelectCorridor}
              onNavigateView={handleNavigateView}
              quotes={state.quotes}
              walletSummary={state.walletSummary}
              splitRules={state.splitRules}
              cumulativeSavedIdr={state.cumulativeSavedIdr}
              completedSettlements={state.completedSettlements}
              integrity={state.integrity}
              orderBook={state.orderBook}
              recentMatches={state.recentMatches}
              onInspectReceipt={handleInspectReceipt}
            />
          )}

          {activeView === 'swap' && (
            <SwapTerminalPanel
              corridor={corridor}
              onSelectCorridor={handleSelectCorridor}
              quotes={state.quotes}
              wallets={state.wallets}
              splitRules={state.splitRules}
              orderBook={state.orderBook}
              myOrders={state.myOrders}
              loadingBook={loadingBook}
              bookError={bookError}
              bookFilter={bookFilter}
              onChangeBookFilter={handleChangeBookFilter}
              onRefreshData={() => reloadAllUserData(bookFilter)}
              onInspectReceipt={handleInspectReceipt}
            />
          )}

          {activeView === 'wallets' && (
            <WalletsPanel
              wallets={state.wallets}
              summary={state.walletSummary}
              onRefreshData={() => reloadAllUserData(bookFilter)}
              onJumpToSwap={(curr: CurrencyCode) => {
                if (curr !== 'IDR') {
                  handleSelectCorridor(curr as FxCurrencyCode);
                }
                handleNavigateView('swap');
              }}
            />
          )}

          {activeView === 'splits' && (
            <AutoSplitPanel
              rules={state.splitRules}
              distributions={state.splitDistributions}
              onRefreshData={() => reloadAllUserData(bookFilter)}
            />
          )}

          {activeView === 'ledger' && (
            <LedgerReceiptsPanel
              entries={state.ledgerEntries}
              integrity={state.integrity}
              onInspectReceipt={handleInspectReceipt}
              onRefreshIntegrity={() => reloadAllUserData(bookFilter)}
            />
          )}

          {activeView === 'profile' && (
            <ProfilePanel
              user={state.user}
              walletSummary={state.walletSummary}
              completedSettlements={state.completedSettlements}
              cumulativeSavedIdr={state.cumulativeSavedIdr}
              securityLogs={state.securityLogs}
              loggingOut={loggingOut}
              onRefreshData={() => reloadAllUserData(bookFilter)}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      {/* MOBILE NAVIGATION DRAWER (Native <dialog>) */}
      <NativeModalDialog
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        title="Menu KirimUtuh"
        maxWidthClass="max-w-sm"
      >
        {renderNeoBankSidebar(false)}
      </NativeModalDialog>

      {/* QUICK SEARCH & COMMAND DIALOG (Ctrl+K / Cmd+K) */}
      <NativeModalDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Navigasi Cepat & Pencarian Resi"
        subtitle="Lompat ke modul, koridor mata uang, atau masukkan nomor resi KU-..."
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="cmd-search-input" className="sr-only">
              Ketik kata kunci atau nomor resi
            </label>
            <input
              id="cmd-search-input"
              type="search"
              autoFocus
              placeholder="Contoh: SAR, Profil Saya, atau KU-20261204-..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-4 text-sm text-[var(--ku-text-primary)]"
            />
          </div>

          {searchQuery.trim().toUpperCase().startsWith('KU-') && (
            <button
              type="button"
              onClick={() => {
                const code = searchQuery.trim().toUpperCase();
                setSearchOpen(false);
                void handleInspectReceipt(code);
              }}
              className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] px-4 text-xs font-bold text-[var(--ku-accent-text)]"
            >
              <span>Buka Dokumen Smart e-Receipt: {searchQuery.trim().toUpperCase()}</span>
              <span>Buka</span>
            </button>
          )}

          <div className="space-y-1">
            <p className="font-mono text-[11px] font-semibold text-[var(--ku-text-muted)]">
              MODUL WORKSPACE
            </p>
            {NAV_ITEMS.filter((i) =>
              i.label.toLowerCase().includes(searchQuery.toLowerCase())
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  handleNavigateView(item.id);
                  setSearchOpen(false);
                }}
                className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 text-left text-xs font-semibold text-[var(--ku-text-primary)] hover:bg-[var(--ku-bg-subtle)]"
              >
                <span>{item.label}</span>
                <span className="font-mono text-[11px] text-[var(--ku-text-muted)]">Buka</span>
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <p className="font-mono text-[11px] font-semibold text-[var(--ku-text-muted)]">
              PILIH KORIDOR VALAS
            </p>
            <div className="grid grid-cols-3 gap-2">
              {FX_CURRENCY_CODES.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    handleSelectCorridor(code);
                    setSearchOpen(false);
                  }}
                  className="min-h-[44px] rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] font-mono text-xs font-bold text-[var(--ku-text-primary)] hover:border-[var(--ku-border-strong)]"
                >
                  {code} / IDR
                </button>
              ))}
            </div>
          </div>
        </div>
      </NativeModalDialog>

      {/* MULTI-ROLE DEMO PERSONA SWITCHER DIALOG */}
      <NativeModalDialog
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        title="Beralih Aktor Simulasi Evaluasi"
        subtitle="Gunakan panel ini untuk menguji alur Pengirim, Pencari Valas, dan Keluarga Penerima dalam satu sesi."
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="font-mono text-[11px] font-semibold text-[var(--ku-text-muted)]">
              AKUN DEMO SIAP PAKAI (PIN: 123456)
            </p>
            {DEMO_PERSONAS.map((p) => {
              const isCurrent = state.user?.email === p.email;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={switchingPersona !== null}
                  onClick={() => handleSwitchPersona(p.id)}
                  className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded-xl border p-3 text-left text-xs transition-colors ${
                    isCurrent
                      ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)]'
                      : 'border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] hover:border-[var(--ku-border-strong)]'
                  }`}
                >
                  <div>
                    <p className="font-bold text-[var(--ku-text-primary)]">{p.name}</p>
                    <p className="text-[11px] text-[var(--ku-text-secondary)]">{p.roleLabel}</p>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-[var(--ku-accent-text)]">
                    {switchingPersona === p.id
                      ? 'Memuat...'
                      : isCurrent
                        ? 'Aktif'
                        : 'Gunakan'}
                  </span>
                </button>
              );
            })}
          </div>

          {authFeedback && (
            <p role="alert" className="text-xs font-medium text-[var(--ku-danger-text)]">
              {authFeedback}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ku-border)] pt-3">
            <Link
              href="/register?switch=1"
              onClick={() => setAccountModalOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-xs font-bold text-[var(--ku-accent-text)] hover:underline"
            >
              Buat Akun Baru Lainnya
            </Link>

            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--ku-danger-text)]/35 bg-[var(--ku-danger-soft)] px-3.5 text-xs font-bold text-[var(--ku-danger-text)]"
            >
              {loggingOut ? 'Keluar...' : 'Keluar ke Halaman Login'}
            </button>
          </div>
        </div>
      </NativeModalDialog>

      {/* SMART E-RECEIPT INSPECTOR DIALOG */}
      <NativeModalDialog
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        title="Bukti Transaksi Digital (Smart e-Receipt)"
        subtitle="Rekaman permanen penyelesaian P2P Mid-Market & distribusi keluarga."
      >
        {loadingReceipt && (
          <p className="py-6 text-center text-xs text-[var(--ku-text-secondary)]">
            Memuat dokumen resi dari PostgreSQL...
          </p>
        )}

        {!loadingReceipt && receiptError && (
          <p role="alert" className="rounded-xl bg-[var(--ku-danger-soft)] p-4 text-xs text-[var(--ku-danger-text)]">
            {receiptError}
          </p>
        )}

        {!loadingReceipt && activeReceipt && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] p-4">
              <p className="font-mono text-xs font-bold text-[var(--ku-accent-text)]">
                {activeReceipt.receipt_number}
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-[var(--ku-text-primary)]">
                Rp {activeReceipt.settled_idr_amount.toLocaleString('id-ID')}
              </p>
              <p className="mt-1 text-[var(--ku-text-secondary)]">
                {activeReceipt.matched_fx_amount.toLocaleString('en-US')} {activeReceipt.base_currency} @ Rp{' '}
                {activeReceipt.mid_market_execution_rate.toLocaleString('id-ID')} (0% Spread)
              </p>
            </div>

            <dl className="space-y-2 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-3.5">
              <div className="flex justify-between">
                <dt className="text-[var(--ku-text-muted)]">Waktu Penyelesaian</dt>
                <dd className="font-mono text-[var(--ku-text-primary)]">
                  {new Date(activeReceipt.executed_at).toLocaleString('id-ID')}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--ku-text-muted)]">Biaya Bank Diselamatkan</dt>
                <dd className="font-mono font-bold text-[var(--ku-accent-text)]">
                  +Rp {activeReceipt.bank_fee_saved_idr.toLocaleString('id-ID')}
                </dd>
              </div>
            </dl>

            {activeReceipt.auto_split_applied && activeReceipt.auto_split_breakdown.length > 0 && (
              <div>
                <p className="mb-2 font-mono text-[11px] font-bold text-[var(--ku-text-muted)]">
                  RINCIAN DISTRIBUSI AUTO-SPLIT KELUARGA
                </p>
                <ul className="space-y-2">
                  {activeReceipt.auto_split_breakdown.map((item) => (
                    <li
                      key={`${item.title}-${item.account_number}`}
                      className="flex items-center justify-between rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-3"
                    >
                      <div>
                        <p className="font-bold text-[var(--ku-text-primary)]">
                          {item.title} ({item.percentage_share}%)
                        </p>
                        <p className="font-mono text-[11px] text-[var(--ku-text-muted)]">
                          {item.recipient_name} • {item.bank_or_ewallet_name} ({item.account_number})
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[var(--ku-accent-text)]">
                        Rp {item.allocated_idr_amount.toLocaleString('id-ID')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </NativeModalDialog>
    </div>
  );
}
