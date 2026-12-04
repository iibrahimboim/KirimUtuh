'use client';

import type {
  EnrichedWalletItem,
  OrderBookRow,
  SplitRuleItem,
  UserOrderRow,
} from '@/components/dashboard/types';
import { LiquidGlassCard } from '@/components/ui/LiquidGlassCard';
import type { ExchangeRateQuote, FxCurrencyCode } from '@/lib/types/domain';
import { FX_CURRENCY_CODES } from '@/lib/types/domain';
import React, { useId, useState } from 'react';

interface SwapTerminalPanelProps {
  corridor: FxCurrencyCode;
  onSelectCorridor: (code: FxCurrencyCode) => void;
  quotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  wallets: EnrichedWalletItem[];
  splitRules: SplitRuleItem[];
  orderBook: OrderBookRow[];
  myOrders: UserOrderRow[];
  loadingBook: boolean;
  bookError: string | null;
  bookFilter: 'ALL' | FxCurrencyCode;
  onChangeBookFilter: (filter: 'ALL' | FxCurrencyCode) => void;
  onRefreshData: () => Promise<void>;
  onInspectReceipt: (receiptNumber: string) => void;
}

export function SwapTerminalPanel({
  corridor,
  onSelectCorridor,
  quotes,
  wallets,
  splitRules,
  orderBook,
  myOrders,
  loadingBook,
  bookError,
  bookFilter,
  onChangeBookFilter,
  onRefreshData,
  onInspectReceipt,
}: SwapTerminalPanelProps) {
  const bookTableCaptionId = useId();

  const [side, setSide] = useState<'SELL' | 'BUY'>('SELL');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [amount, setAmount] = useState<string>('250');
  const [targetRate, setTargetRate] = useState<string>('');
  const [autoSplit, setAutoSplit] = useState<boolean>(true);
  const [pin, setPin] = useState<string>('123456');

  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<{
    status: string;
    filledAmount: number;
    receiptNumbers: string[];
  } | null>(null);

  const liveMidRate = quotes[corridor]?.mid_market_rate ?? 18407;
  const parsedAmount = Math.max(0, Number(amount) || 0);
  const effectiveRate =
    orderType === 'MARKET'
      ? liveMidRate
      : Math.max(0, Number(targetRate) || liveMidRate);
  const estimatedIdr =
    side === 'SELL'
      ? Math.floor(parsedAmount * effectiveRate)
      : Math.ceil(parsedAmount * effectiveRate);

  const fxWallet = wallets.find((w) => w.currency_code === corridor);
  const idrWallet = wallets.find((w) => w.currency_code === 'IDR');

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessReceipt(null);

    if (parsedAmount < 1) {
      setFormError('Nominal pertukaran minimal adalah 1 unit valuta asing.');
      return;
    }

    if (!/^[0-9]{6}$/.test(pin)) {
      setFormError('PIN Keamanan wajib terdiri dari tepat 6 digit angka.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          side,
          baseCurrency: corridor,
          amount: parsedAmount,
          orderType,
          targetRate: orderType === 'LIMIT' ? Number(targetRate || liveMidRate) : undefined,
          autoSplit: side === 'SELL' ? autoSplit : false,
          pin,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFormError(data.message ?? 'Gagal mengeksekusi pesanan P2P.');
        return;
      }

      const receipts = Array.isArray(data.matches)
        ? data.matches.map((m: { receipt_number: string }) => m.receipt_number)
        : [];

      setSuccessReceipt({
        status: data.order.status,
        filledAmount: Number(data.order.filled_amount),
        receiptNumbers: receipts,
      });

      await onRefreshData();
    } catch {
      setFormError('Gagal menghubungi endpoint P2P Matching Engine.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setCancellingId(orderId);
    setFormError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFormError(data.message ?? 'Gagal membatalkan pesanan.');
        return;
      }
      await onRefreshData();
    } catch {
      setFormError('Gagal menghubungi server untuk pembatalan Escrow.');
    } finally {
      setCancellingId(null);
    }
  };

  const myActiveOrders = myOrders.filter(
    (o) => o.status === 'OPEN' || o.status === 'PARTIAL'
  );

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* LEFT COLUMN: P2P Swap Order Ticket (Liquid Glass) */}
      <LiquidGlassCard as="section" className="p-5 sm:p-6 xl:col-span-5">
        <header>
          <h2 className="text-lg font-bold text-[var(--ku-text-primary)]">
            Terminal Kirim & P2P Mid-Market Swap
          </h2>
          <p className="mt-1 text-xs text-[var(--ku-text-secondary)]">
            Eksekusi pertukaran 0% spread dengan penguncian Escrow PostgreSQL dan PIN 6 digit.
          </p>
        </header>

        <form onSubmit={handleSubmitOrder} className="mt-5 space-y-4">
          {/* Side Selector: SELL Valas (Sender) vs BUY Valas (Seeker) */}
          <div
            role="group"
            aria-label="Pilih arah transaksi P2P"
            className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-1"
          >
            <button
              type="button"
              onClick={() => setSide('SELL')}
              className={`min-h-[44px] rounded-lg text-xs font-bold transition-colors ${
                side === 'SELL'
                  ? 'bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                  : 'text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]'
              }`}
            >
              Jual Valas ke IDR (Kirim)
            </button>
            <button
              type="button"
              onClick={() => setSide('BUY')}
              className={`min-h-[44px] rounded-lg text-xs font-bold transition-colors ${
                side === 'BUY'
                  ? 'bg-[var(--ku-cyan-text)] text-slate-950'
                  : 'text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]'
              }`}
            >
              Beli Valas pakai IDR
            </button>
          </div>

          {/* Corridor & Order Type */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="swap-corridor"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Koridor Mata Uang
              </label>
              <select
                id="swap-corridor"
                value={corridor}
                onChange={(e) => {
                  const next = e.target.value as FxCurrencyCode;
                  onSelectCorridor(next);
                  setTargetRate(String(Math.round(quotes[next]?.mid_market_rate ?? 0)));
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 font-mono text-sm font-semibold text-[var(--ku-text-primary)]"
              >
                {FX_CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c} / IDR
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="swap-order-type"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Metode Eksekusi
              </label>
              <select
                id="swap-order-type"
                value={orderType}
                onChange={(e) => {
                  const nextType = e.target.value as 'MARKET' | 'LIMIT';
                  setOrderType(nextType);
                  if (nextType === 'LIMIT' && !targetRate) {
                    setTargetRate(String(Math.round(liveMidRate)));
                  }
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-sm font-medium text-[var(--ku-text-primary)]"
              >
                <option value="MARKET">Market Swap (Kurs Tengah)</option>
                <option value="LIMIT">Limit Swap (Target Kurs)</option>
              </select>
            </div>
          </div>

          {/* Wallet Available Balance Hint */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 py-2.5 text-xs">
            <span className="text-[var(--ku-text-muted)]">
              Saldo Tersedia ({side === 'SELL' ? corridor : 'IDR'}):
            </span>
            <span className="font-mono font-semibold text-[var(--ku-text-primary)]">
              {side === 'SELL'
                ? `${(fxWallet?.available_balance ?? 0).toLocaleString('en-US')} ${corridor}`
                : `Rp ${(idrWallet?.available_balance ?? 0).toLocaleString('id-ID')}`}
            </span>
          </div>

          {/* Nominal Input */}
          <div>
            <label
              htmlFor="swap-amount"
              className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
            >
              Nominal {corridor} yang Dipertukarkan
            </label>
            <input
              id="swap-amount"
              type="number"
              min={1}
              step="any"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 font-mono text-base font-bold text-[var(--ku-text-primary)]"
            />
          </div>

          {orderType === 'LIMIT' && (
            <div>
              <label
                htmlFor="swap-limit-rate"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                {side === 'SELL' ? 'Kurs Minimum Diterima' : 'Kurs Maksimum Dibayar'} (IDR per 1 {corridor})
              </label>
              <input
                id="swap-limit-rate"
                type="number"
                min={1}
                step="any"
                required
                value={targetRate}
                onChange={(e) => setTargetRate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 font-mono text-sm font-semibold text-[var(--ku-text-primary)]"
              />
            </div>
          )}

          {/* Smart Purpose Auto-Split Toggle (Only for SELL Valas -> IDR) */}
          {side === 'SELL' && (
            <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 py-2.5 text-xs">
              <span>
                <strong className="block font-semibold text-[var(--ku-text-primary)]">
                  Aktifkan Smart Purpose Auto-Split
                </strong>
                <span className="text-[var(--ku-text-muted)]">
                  Bagi otomatis ke {splitRules.length} rekening keluarga saat cocok
                </span>
              </span>
              <input
                type="checkbox"
                checked={autoSplit}
                onChange={(e) => setAutoSplit(e.target.checked)}
                className="h-5 w-5 accent-blue-500"
              />
            </label>
          )}

          {/* 6-Digit PIN Guard */}
          <div>
            <label
              htmlFor="swap-pin"
              className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
            >
              PIN Transaksi 6 Digit (Default akun demo: 123456)
            </label>
            <input
              id="swap-pin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 font-mono text-sm tracking-[0.25em] text-[var(--ku-text-primary)]"
            />
          </div>

          {/* Live Settlement Preview */}
          <div className="rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--ku-text-secondary)]">
                {side === 'SELL' ? 'Estimasi Hasil Konversi IDR' : 'Dana Escrow IDR Dikunci'}
              </span>
              <span className="font-mono text-base font-bold text-[var(--ku-accent-text)]">
                Rp {estimatedIdr.toLocaleString('id-ID')}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[var(--ku-text-muted)]">
              Kurs referensi: Rp {effectiveRate.toLocaleString('id-ID')} • Potongan Spread: 0%
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/40 bg-[var(--ku-danger-soft)] p-3 text-xs font-medium text-[var(--ku-danger-text)]"
            >
              {formError}
            </div>
          )}

          {successReceipt && (
            <div
              role="status"
              className="rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] p-3.5 text-xs"
            >
              <p className="font-bold text-[var(--ku-accent-text)]">
                Status Pesanan: {successReceipt.status} (Terpenuhi: {successReceipt.filledAmount} {corridor})
              </p>
              {successReceipt.receiptNumbers.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {successReceipt.receiptNumbers.map((rNo) => (
                    <button
                      key={rNo}
                      type="button"
                      onClick={() => onInspectReceipt(rNo)}
                      className="min-h-[44px] rounded-lg border border-[var(--ku-border-strong)] bg-[var(--ku-bg-elevated)] px-3 font-mono text-xs font-semibold text-[var(--ku-accent-text)]"
                    >
                      Lihat Resi {rNo}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-[var(--ku-text-secondary)]">
                  Dana telah dikunci aman di Escrow dan tampil pada Live Order Book.
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--ku-accent-solid)] px-5 text-sm font-bold text-[var(--ku-accent-on-solid)] transition-colors hover:bg-[var(--ku-accent-solid-hover)] disabled:opacity-60"
          >
            {submitting
              ? 'Mengunci Escrow & Mencocokkan...'
              : side === 'SELL'
                ? `Tukar & Kirim ${corridor} Sekarang`
                : `Pasang Order Beli ${corridor}`}
          </button>
        </form>
      </LiquidGlassCard>

      {/* RIGHT COLUMN: Live P2P Order Book + User Open Escrow Orders */}
      <div className="space-y-6 xl:col-span-7">
        <LiquidGlassCard as="section" refract={false} className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--ku-text-primary)]">
                Papan Pasar Live P2P Order Book
              </h2>
              <p className="text-xs text-[var(--ku-text-muted)]">
                Urutan Price-Time Priority (FIFO) • Mendukung Partial Fill
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter mata uang Order Book"
            className="mt-4 flex flex-wrap gap-1.5"
          >
            {(['ALL', ...FX_CURRENCY_CODES] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => onChangeBookFilter(tab)}
                className={`min-h-[44px] min-w-[44px] rounded-lg border px-3 font-mono text-xs font-semibold transition-colors ${
                  bookFilter === tab
                    ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                    : 'border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]'
                }`}
              >
                {tab === 'ALL' ? 'SEMUA' : tab}
              </button>
            ))}
          </div>

          {loadingBook && (
            <div aria-busy="true" className="mt-4 space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 animate-pulse rounded-xl bg-[var(--ku-bg-subtle)]" />
              ))}
            </div>
          )}

          {!loadingBook && bookError && (
            <div role="alert" className="mt-4 rounded-xl bg-[var(--ku-danger-soft)] p-4 text-xs text-[var(--ku-danger-text)]">
              <p>{bookError}</p>
              <button
                type="button"
                onClick={() => onChangeBookFilter(bookFilter)}
                className="mt-2 min-h-[44px] rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-3 font-semibold text-[var(--ku-text-primary)]"
              >
                Muat Ulang
              </button>
            </div>
          )}

          {!loadingBook && !bookError && orderBook.length === 0 && (
            <div className="mt-4 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-6 text-center text-xs">
              <p className="font-semibold text-[var(--ku-text-primary)]">
                Belum ada antrean terbuka untuk koridor {bookFilter === 'ALL' ? 'ini' : `${bookFilter}/IDR`}.
              </p>
              <p className="mt-1 text-[var(--ku-text-secondary)]">
                Gunakan formulir di sebelah kiri untuk menempatkan pesanan pertama pada koridor ini.
              </p>
            </div>
          )}

          {!loadingBook && !bookError && orderBook.length > 0 && (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={bookTableCaptionId}
              className="ku-table-region mt-4"
            >
              <table className="ku-stackable text-left text-xs">
                <caption id={bookTableCaptionId} className="sr-only">
                  Daftar antrean aktif P2P Order Book
                </caption>
                <thead className="bg-[var(--ku-bg-subtle)] font-mono text-[11px] text-[var(--ku-text-muted)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Sisi & Koridor</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Sisa Terbuka</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Batas Kurs</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Tipe & Escrow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ku-border)]">
                  {orderBook.map((row) => (
                    <tr key={row.id} className="hover:bg-[var(--ku-bg-subtle)]/60">
                      <td data-label="Sisi & Koridor" className="px-4 py-3">
                        <span
                          className={`inline-block rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            row.side === 'BUY'
                              ? 'bg-[var(--ku-cyan-soft)] text-[var(--ku-cyan-text)]'
                              : 'bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                          }`}
                        >
                          {row.side === 'BUY' ? 'BELI' : 'JUAL'}
                        </span>
                        <span className="ml-2 font-mono font-bold text-[var(--ku-text-primary)]">
                          {row.base_currency}/IDR
                        </span>
                      </td>
                      <td data-label="Sisa Terbuka" className="px-4 py-3 font-mono font-semibold tabular-nums text-[var(--ku-text-primary)]">
                        {row.open_amount.toLocaleString('en-US')} {row.base_currency}
                      </td>
                      <td data-label="Batas Kurs" className="px-4 py-3 font-mono tabular-nums text-[var(--ku-text-secondary)]">
                        Rp {row.exchange_rate.toLocaleString('id-ID')}
                      </td>
                      <td data-label="Tipe & Escrow" className="px-4 py-3 text-right font-mono text-[11px] text-[var(--ku-accent-text)]">
                        {row.order_type} • {row.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </LiquidGlassCard>

        {/* User's Own Active Escrow Orders with Cancel Action */}
        <LiquidGlassCard as="section" className="p-5 sm:p-6">
          <h2 className="text-base font-bold text-[var(--ku-text-primary)]">
            Pesanan Escrow Aktif Saya ({myActiveOrders.length})
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ku-text-muted)]">
            Pesanan yang belum terpenuhi dapat dibatalkan kapan saja untuk mencairkan kembali dana Escrow.
          </p>

          {myActiveOrders.length === 0 ? (
            <p className="mt-4 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-4 text-xs text-[var(--ku-text-secondary)]">
              Tidak ada dana yang sedang menunggu antrean pada akun Anda.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {myActiveOrders.map((ord) => (
                <li
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-3.5 text-xs"
                >
                  <div>
                    <p className="font-mono font-bold text-[var(--ku-text-primary)]">
                      {ord.side} {ord.amount.toLocaleString('en-US')} {ord.base_currency} @ Rp{' '}
                      {ord.exchange_rate.toLocaleString('id-ID')}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[var(--ku-text-muted)]">
                      Terpenuhi: {ord.filled_amount} {ord.base_currency} • Sisa Escrow:{' '}
                      {ord.remaining_escrow_amount.toLocaleString('en-US')} {ord.locked_escrow_currency}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={cancellingId === ord.id}
                    onClick={() => handleCancelOrder(ord.id)}
                    className="min-h-[44px] rounded-lg border border-red-500/40 bg-[var(--ku-danger-soft)] px-3.5 text-xs font-semibold text-[var(--ku-danger-text)] hover:bg-red-500/20 disabled:opacity-60"
                  >
                    {cancellingId === ord.id ? 'Membatalkan...' : 'Batalkan & Cairkan Escrow'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </LiquidGlassCard>
      </div>
    </div>
  );
}
