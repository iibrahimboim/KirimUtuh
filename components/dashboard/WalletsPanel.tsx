'use client';

import type { EnrichedWalletItem, WalletSummary } from '@/components/dashboard/types';
import { LiquidGlassCard } from '@/components/ui/LiquidGlassCard';
import { CURRENCY_CODES, type CurrencyCode } from '@/lib/types/domain';
import React, { useState } from 'react';

interface WalletsPanelProps {
  wallets: EnrichedWalletItem[];
  summary: WalletSummary;
  onRefreshData: () => Promise<void>;
  onJumpToSwap: (currency: CurrencyCode) => void;
}

const CURRENCY_LABELS: Record<CurrencyCode, string> = {
  IDR: 'Indonesian Rupiah',
  USD: 'United States Dollar',
  JPY: 'Japanese Yen',
  SGD: 'Singapore Dollar',
  MYR: 'Malaysian Ringgit',
  EUR: 'Euro',
  SAR: 'Saudi Riyal',
};

export function WalletsPanel({
  wallets,
  summary,
  onRefreshData,
  onJumpToSwap,
}: WalletsPanelProps) {
  const [depositCurrency, setDepositCurrency] = useState<CurrencyCode>('USD');
  const [depositAmount, setDepositAmount] = useState<string>('500');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsed = Number(depositAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFeedback({ ok: false, text: 'Masukkan nominal deposit lebih dari 0.' });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: depositCurrency,
          amount: parsed,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          ok: false,
          text: data.message ?? 'Gagal melakukan deposit simulasi.',
        });
        return;
      }

      setFeedback({
        ok: true,
        text: `Berhasil menambahkan +${parsed.toLocaleString('en-US')} ${depositCurrency} ke dompet dan tercatat di buku besar.`,
      });
      await onRefreshData();
    } catch {
      setFeedback({ ok: false, text: 'Tidak dapat menghubungi endpoint dompet.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Portfolio Summary + Deposit Form Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <LiquidGlassCard as="section" className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-5">
          <div>
            <p className="text-xs font-medium text-[var(--ku-text-secondary)]">
              Total Valuasi Multi-Mata Uang (7 Dompet)
            </p>
            <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[var(--ku-text-primary)]">
              Rp {summary.total_portfolio_valuation_idr.toLocaleString('id-ID')}
            </p>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-[var(--ku-border)] pt-4 text-xs">
            <div>
              <dt className="text-[var(--ku-text-muted)]">Saldo Siap Pakai</dt>
              <dd className="mt-1 font-mono font-bold text-[var(--ku-accent-text)]">
                Rp {summary.available_valuation_idr.toLocaleString('id-ID')}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--ku-text-muted)]">Terkunci di Escrow P2P</dt>
              <dd className="mt-1 font-mono font-bold text-[var(--ku-cyan-text)]">
                Rp {summary.locked_escrow_valuation_idr.toLocaleString('id-ID')}
              </dd>
            </div>
          </dl>
        </LiquidGlassCard>

        <LiquidGlassCard as="section" className="p-5 sm:p-6 lg:col-span-7">
          <h2 className="text-base font-bold text-[var(--ku-text-primary)]">
            Top-Up Simulasi Virtual Wallet
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ku-text-secondary)]">
            Isi saldo simulasi mata uang apa saja untuk menguji penukaran P2P dan Auto-Split keluarga.
          </p>

          <form onSubmit={handleDeposit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label htmlFor="wallet-dep-curr" className="block text-xs font-semibold text-[var(--ku-text-secondary)]">
                Mata Uang
              </label>
              <select
                id="wallet-dep-curr"
                value={depositCurrency}
                onChange={(e) => setDepositCurrency(e.target.value as CurrencyCode)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 font-mono text-sm font-semibold text-[var(--ku-text-primary)]"
              >
                {CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <label htmlFor="wallet-dep-amt" className="block text-xs font-semibold text-[var(--ku-text-secondary)]">
                Nominal Top-Up
              </label>
              <input
                id="wallet-dep-amt"
                type="number"
                min={1}
                step="any"
                required
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 font-mono text-sm font-bold text-[var(--ku-text-primary)]"
              />
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--ku-accent-solid)] px-4 text-xs font-bold text-[var(--ku-accent-on-solid)] hover:bg-[var(--ku-accent-solid-hover)] disabled:opacity-60"
              >
                {loading ? 'Memproses...' : 'Tambah Saldo'}
              </button>
            </div>
          </form>

          {feedback && (
            <p
              role={feedback.ok ? 'status' : 'alert'}
              className={`mt-3 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                feedback.ok
                  ? 'bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                  : 'bg-[var(--ku-danger-soft)] text-[var(--ku-danger-text)]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </LiquidGlassCard>
      </div>

      {/* 7 Currency Wallet Liquid Glass Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {wallets.map((w) => (
          <LiquidGlassCard key={w.id} className="flex flex-col justify-between p-5">
            <div>
              <header className="flex items-center justify-between gap-2">
                <span className="font-mono text-base font-bold text-[var(--ku-text-primary)]">
                  {w.currency_code}
                </span>
                <span className="text-[11px] text-[var(--ku-text-muted)]">
                  {CURRENCY_LABELS[w.currency_code]}
                </span>
              </header>

              <p className="mt-3 font-mono text-xl font-bold tabular-nums text-[var(--ku-text-primary)]">
                {w.currency_code === 'IDR' ? 'Rp ' : ''}
                {w.available_balance.toLocaleString(
                  w.currency_code === 'IDR' ? 'id-ID' : 'en-US'
                )}{' '}
                {w.currency_code !== 'IDR' ? w.currency_code : ''}
              </p>

              <p className="mt-1 font-mono text-xs text-[var(--ku-text-muted)]">
                Escrow terkunci: {w.locked_escrow_balance.toLocaleString('en-US')} {w.currency_code}
              </p>
            </div>

            <footer className="mt-4 flex items-center justify-between border-t border-[var(--ku-border)] pt-3 text-xs">
              <span className="font-mono text-[11px] text-[var(--ku-text-secondary)]">
                Setara Rp {w.valuation_idr.toLocaleString('id-ID')}
              </span>
              {w.currency_code !== 'IDR' && (
                <button
                  type="button"
                  onClick={() => onJumpToSwap(w.currency_code)}
                  className="min-h-[44px] px-2 font-semibold text-[var(--ku-cyan-text)] hover:underline"
                >
                  Tukar P2P
                </button>
              )}
            </footer>
          </LiquidGlassCard>
        ))}
      </div>
    </div>
  );
}
