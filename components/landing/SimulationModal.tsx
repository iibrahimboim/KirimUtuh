'use client';

import type { ExchangeRateQuote, FxCurrencyCode } from '@/lib/types/domain';
import { FX_CURRENCY_CODES } from '@/lib/types/domain';
import React, { useEffect, useRef, useState } from 'react';

interface SimulationModalProps {
  open: boolean;
  onClose: () => void;
  quotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  initialCurrency: FxCurrencyCode;
  initialAmount: number;
  onOrderSuccess: () => void;
}

interface ExecutedMatchSummary {
  receipt_number: string;
  matched_fx_amount: number;
  execution_rate: number;
  settled_idr_amount: number;
  auto_split_applied: boolean;
  auto_split_breakdown?: Array<{
    title: string;
    percentage_share: number;
    allocated_idr_amount: number;
  }> | null;
}

export function SimulationModal({
  open,
  onClose,
  quotes,
  initialCurrency,
  initialAmount,
  onOrderSuccess,
}: SimulationModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [currency, setCurrency] = useState<FxCurrencyCode>(initialCurrency);
  const [amount, setAmount] = useState<string>(String(initialAmount));
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [targetRate, setTargetRate] = useState<string>('');
  const [pin, setPin] = useState<string>('123456');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{
    status: string;
    filledAmount: number;
    matches: ExecutedMatchSummary[];
  } | null>(null);

  useEffect(() => {
    setCurrency(initialCurrency);
    setAmount(String(initialAmount));
    setTargetRate(String(Math.round(quotes[initialCurrency]?.mid_market_rate ?? 18400)));
  }, [initialCurrency, initialAmount, quotes]);

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const numericAmount = Math.max(0, Number(amount) || 0);
  const liveMidRate = quotes[currency]?.mid_market_rate ?? 0;
  const effectiveRate =
    orderType === 'MARKET' ? liveMidRate : Math.max(0, Number(targetRate) || liveMidRate);
  const estimatedIdr = Math.floor(numericAmount * effectiveRate);

  const handleExecuteDemoSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setResult(null);

    if (numericAmount < 1) {
      setErrorMessage('Masukkan nominal pertukaran minimal 1 unit mata uang asing.');
      return;
    }

    if (!/^[0-9]{6}$/.test(pin)) {
      setErrorMessage('PIN Keamanan wajib terdiri dari tepat 6 digit angka.');
      return;
    }

    setSubmitting(true);
    try {
      // Sign in with seeded PMI/Freelancer demo persona first
      const authRes = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona: 'sender' }),
      });

      const authData = await authRes.json();
      if (!authRes.ok || !authData.ok) {
        setErrorMessage(
          authData.message ?? 'Gagal mengaktifkan sesi akun demo Pengirim Valas.'
        );
        setSubmitting(false);
        return;
      }

      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          side: 'SELL',
          baseCurrency: currency,
          amount: numericAmount,
          orderType,
          targetRate: orderType === 'LIMIT' ? Number(targetRate) : undefined,
          autoSplit: true,
          pin,
        }),
      });

      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.ok) {
        setErrorMessage(orderData.message ?? 'Pesanan P2P gagal diproses.');
        setSubmitting(false);
        return;
      }

      setResult({
        status: orderData.order.status,
        filledAmount: Number(orderData.order.filled_amount),
        matches: orderData.matches ?? [],
      });
      onOrderSuccess();
    } catch {
      setErrorMessage('Tidak dapat menghubungi server transaksi lokal.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sim-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="obsidian-surface max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="sim-modal-title"
              className="text-lg font-bold text-[var(--ku-text-primary)]"
            >
              Uji Eksekusi P2P Swap & Auto-Split
            </h2>
            <p className="mt-1 text-xs text-[var(--ku-text-secondary)]">
              Terhubung ke akun simulasi Budi Santoso (PMI/Freelancer, PIN demo:{' '}
              <code className="font-mono font-semibold text-[var(--ku-accent-text)]">123456</code>)
              pada PostgreSQL lokal.
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog simulasi transaksi"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-primary)] hover:border-[var(--ku-border-strong)]"
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleExecuteDemoSwap} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sim-currency"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Mata Uang Kiriman
              </label>
              <select
                id="sim-currency"
                value={currency}
                onChange={(e) => {
                  const next = e.target.value as FxCurrencyCode;
                  setCurrency(next);
                  setTargetRate(String(Math.round(quotes[next]?.mid_market_rate ?? 0)));
                }}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 font-mono text-sm text-[var(--ku-text-primary)]"
              >
                {FX_CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code} ke IDR
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="sim-amount"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Nominal ({currency})
              </label>
              <input
                id="sim-amount"
                type="number"
                min={1}
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 font-mono text-sm text-[var(--ku-text-primary)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sim-order-type"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Metode Pencocokan
              </label>
              <select
                id="sim-order-type"
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as 'MARKET' | 'LIMIT')}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-sm text-[var(--ku-text-primary)]"
              >
                <option value="MARKET">Market Swap (0% Kurs Tengah)</option>
                <option value="LIMIT">Limit Swap (Target Kurs)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="sim-pin"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                PIN Transaksi (6 Digit)
              </label>
              <input
                id="sim-pin"
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 font-mono text-sm tracking-widest text-[var(--ku-text-primary)]"
              />
            </div>
          </div>

          {orderType === 'LIMIT' && (
            <div>
              <label
                htmlFor="sim-target-rate"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Target Kurs Minimum (IDR per 1 {currency})
              </label>
              <input
                id="sim-target-rate"
                type="number"
                min={1}
                step="any"
                required
                value={targetRate}
                onChange={(e) => setTargetRate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 font-mono text-sm text-[var(--ku-text-primary)]"
              />
            </div>
          )}

          <div className="rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--ku-text-muted)]">Estimasi Konversi Utuh (0% Spread)</span>
              <span className="font-mono text-sm font-semibold text-[var(--ku-accent-text)]">
                Rp {estimatedIdr.toLocaleString('id-ID')}
              </span>
            </div>
            <p className="mt-1 text-[var(--ku-text-secondary)]">
              Otomatis dibagi 50% Kebutuhan Pokok, 30% Pendidikan, dan 20% Modal Usaha saat cocok di Order Book.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/40 bg-[var(--ku-danger-soft)] p-3 text-xs font-medium text-[var(--ku-danger-text)]"
            >
              {errorMessage}
            </div>
          )}

          {result && (
            <div
              role="status"
              className="rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] p-3.5 text-xs"
            >
              <p className="font-semibold text-[var(--ku-accent-text)]">
                Status Order: {result.status} (Terpenuhi: {result.filledAmount} {currency})
              </p>
              {result.matches.length > 0 ? (
                <div className="mt-2 space-y-2">
                  {result.matches.map((m) => (
                    <div
                      key={m.receipt_number}
                      className="rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] p-2.5"
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-semibold text-[var(--ku-text-primary)]">
                          {m.receipt_number}
                        </span>
                        <span className="text-[var(--ku-accent-text)]">
                          Rp {Number(m.settled_idr_amount).toLocaleString('id-ID')}
                        </span>
                      </div>
                      {m.auto_split_breakdown && (
                        <ul className="mt-1.5 space-y-0.5 text-[11px] text-[var(--ku-text-secondary)]">
                          {m.auto_split_breakdown.map((s) => (
                            <li key={s.title} className="flex justify-between font-mono">
                              <span>
                                {s.percentage_share}% {s.title}
                              </span>
                              <span>Rp {Number(s.allocated_idr_amount).toLocaleString('id-ID')}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-[var(--ku-text-secondary)]">
                  Dana telah dikunci aman di Escrow PostgreSQL dan masuk antrean Live Order Book.
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-4 text-sm font-medium text-[var(--ku-text-primary)]"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-lg bg-[var(--ku-accent-solid)] px-4 text-sm font-semibold text-[var(--ku-accent-on-solid)] transition-colors hover:bg-[var(--ku-accent-solid-hover)] disabled:opacity-60"
            >
              {submitting ? 'Memproses Escrow...' : 'Kirim & Cocokkan Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
