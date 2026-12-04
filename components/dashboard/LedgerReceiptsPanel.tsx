'use client';

import type { LedgerEntryItem } from '@/components/dashboard/types';
import { LiquidGlassCard } from '@/components/ui/LiquidGlassCard';
import type { LedgerIntegrityReport } from '@/lib/types/domain';
import React, { useId, useState } from 'react';

interface LedgerReceiptsPanelProps {
  entries: LedgerEntryItem[];
  integrity: LedgerIntegrityReport;
  onInspectReceipt: (receiptNumber: string) => void;
  onRefreshIntegrity: () => Promise<void>;
}

export function LedgerReceiptsPanel({
  entries,
  integrity,
  onInspectReceipt,
  onRefreshIntegrity,
}: LedgerReceiptsPanelProps) {
  const captionId = useId();
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'SETTLEMENT' | 'ESCROW' | 'DEPOSIT'>('ALL');
  const [verifying, setVerifying] = useState(false);

  const filteredEntries = entries.filter((e) => {
    if (typeFilter === 'ALL') return true;
    if (typeFilter === 'SETTLEMENT') {
      return (
        e.entry_type === 'AUTO_SPLIT_DISTRIBUTION' ||
        e.entry_type === 'SWAP_SETTLEMENT_CREDIT' ||
        e.entry_type === 'SWAP_SETTLEMENT_DEBIT'
      );
    }
    if (typeFilter === 'ESCROW') {
      return e.entry_type === 'ESCROW_LOCK' || e.entry_type === 'ESCROW_RELEASE';
    }
    return e.entry_type === 'DEPOSIT';
  });

  const handleVerify = async () => {
    setVerifying(true);
    try {
      await onRefreshIntegrity();
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* PostgreSQL ACID Invariant Diagnostic Card */}
      <LiquidGlassCard as="section" className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--ku-accent-solid)]" />
              <h2 className="text-base font-bold text-[var(--ku-text-primary)]">
                Status Integritas Buku Besar Atomik PostgreSQL
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--ku-text-secondary)]">
              Memastikan saldo dompet negatif = {integrity.negative_wallets}, selisih kunci Escrow ={' '}
              {integrity.escrow_mismatches.length}, dan selisih pembulatan Auto-Split ={' '}
              {integrity.split_sum_mismatches}.
            </p>
          </div>

          <button
            type="button"
            disabled={verifying}
            onClick={handleVerify}
            className="min-h-[44px] rounded-xl border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] px-4 text-xs font-bold text-[var(--ku-accent-text)] hover:bg-[var(--ku-accent-solid)] hover:text-[var(--ku-accent-on-solid)] disabled:opacity-60"
          >
            {verifying ? 'Memeriksa Invarian...' : 'Jalankan Audit ACID Sekarang'}
          </button>
        </div>
      </LiquidGlassCard>

      {/* Immutable Ledger Table */}
      <LiquidGlassCard as="section" refract={false} className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--ku-text-primary)]">
              Riwayat Mutasi Buku Besar & Smart e-Receipt
            </h2>
            <p className="text-xs text-[var(--ku-text-muted)]">
              Klik nomor resi <code className="font-mono">KU-...</code> untuk membuka dokumen Smart e-Receipt.
            </p>
          </div>

          <div role="group" aria-label="Filter jenis mutasi buku besar" className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Semua' },
                { id: 'SETTLEMENT', label: 'Settlement & Split' },
                { id: 'ESCROW', label: 'Escrow' },
                { id: 'DEPOSIT', label: 'Deposit' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  typeFilter === f.id
                    ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                    : 'border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-secondary)] hover:text-[var(--ku-text-primary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <p className="mt-5 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-6 text-center text-xs text-[var(--ku-text-secondary)]">
            Tidak ada catatan mutasi untuk kategori filter ini.
          </p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={captionId}
            className="ku-table-region mt-4"
          >
            <table className="ku-stackable text-left text-xs">
              <caption id={captionId} className="sr-only">
                Tabel mutasi buku besar transaksi KirimUtuh
              </caption>
              <thead className="bg-[var(--ku-bg-subtle)] font-mono text-[11px] text-[var(--ku-text-muted)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Waktu & Deskripsi</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Tipe</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Mutasi</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Saldo Akhir</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Smart e-Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ku-border)]">
                {filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[var(--ku-bg-subtle)]/50">
                    <td data-label="Deskripsi" className="px-4 py-3.5">
                      <p className="font-medium text-[var(--ku-text-primary)]">
                        {entry.description}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-[var(--ku-text-muted)]">
                        {new Date(entry.created_at).toLocaleString('id-ID')}
                      </p>
                    </td>
                    <td data-label="Tipe" className="px-4 py-3.5 font-mono text-[11px] text-[var(--ku-text-secondary)]">
                      {entry.entry_type}
                    </td>
                    <td
                      data-label="Mutasi"
                      className={`px-4 py-3.5 font-mono font-bold tabular-nums ${
                        entry.direction === 'CREDIT'
                          ? 'text-[var(--ku-accent-text)]'
                          : 'text-[var(--ku-cyan-text)]'
                      }`}
                    >
                      {entry.direction === 'CREDIT' ? '+' : '-'}
                      {entry.amount.toLocaleString('en-US')} {entry.currency_code}
                    </td>
                    <td data-label="Saldo Akhir" className="px-4 py-3.5 font-mono tabular-nums text-[var(--ku-text-secondary)]">
                      {entry.available_balance_after.toLocaleString('en-US')} {entry.currency_code}
                    </td>
                    <td data-label="e-Receipt" className="px-4 py-3.5 text-right">
                      {entry.receipt_number ? (
                        <button
                          type="button"
                          onClick={() => onInspectReceipt(entry.receipt_number!)}
                          className="min-h-[44px] rounded-lg border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] px-2.5 font-mono text-[11px] font-semibold text-[var(--ku-accent-text)] hover:bg-[var(--ku-accent-solid)] hover:text-[var(--ku-accent-on-solid)]"
                        >
                          {entry.receipt_number}
                        </button>
                      ) : (
                        <span className="font-mono text-[11px] text-[var(--ku-text-muted)]">
                          Internal
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </LiquidGlassCard>
    </div>
  );
}
