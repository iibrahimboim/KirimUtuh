'use client';

import type {
  SplitDistributionRow,
  SplitRuleItem,
} from '@/components/dashboard/types';
import { LiquidGlassCard } from '@/components/ui/LiquidGlassCard';
import type { SplitCategory } from '@/lib/types/domain';
import React, { useEffect, useState } from 'react';

interface AutoSplitPanelProps {
  rules: SplitRuleItem[];
  distributions: SplitDistributionRow[];
  onRefreshData: () => Promise<void>;
}

const CATEGORY_OPTIONS: Array<{ value: SplitCategory; label: string }> = [
  { value: 'ESSENTIAL_LIVING', label: 'Kebutuhan Pokok' },
  { value: 'EDUCATION', label: 'Tabungan Pendidikan' },
  { value: 'BUSINESS_CAPITAL', label: 'Modal Usaha Desa' },
  { value: 'EMERGENCY', label: 'Dana Darurat' },
  { value: 'HEALTHCARE', label: 'Kesehatan Keluarga' },
  { value: 'CUSTOM', label: 'Pos Khusus' },
];

export function AutoSplitPanel({
  rules,
  distributions,
  onRefreshData,
}: AutoSplitPanelProps) {
  const [draftRules, setDraftRules] = useState<SplitRuleItem[]>(rules);
  const [pin, setPin] = useState<string>('123456');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (rules.length > 0) {
      setDraftRules(rules);
    } else {
      setDraftRules([
        {
          category: 'ESSENTIAL_LIVING',
          title: 'Kebutuhan Pokok Keluarga',
          recipient_name: 'Ibu Siti Aminah',
          bank_or_ewallet_name: 'BRI',
          account_number: '034101008942501',
          percentage_share: 50,
        },
        {
          category: 'EDUCATION',
          title: 'Tabungan Pendidikan Anak',
          recipient_name: 'Raka Santoso',
          bank_or_ewallet_name: 'Bank Mandiri',
          account_number: '1330019283746',
          percentage_share: 30,
        },
        {
          category: 'BUSINESS_CAPITAL',
          title: 'Modal Usaha Desa',
          recipient_name: 'Koperasi Tani Makmur',
          bank_or_ewallet_name: 'BCA',
          account_number: '8720394812',
          percentage_share: 20,
        },
      ]);
    }
  }, [rules]);

  const totalPct =
    Math.round(
      draftRules.reduce((acc, item) => acc + (Number(item.percentage_share) || 0), 0) * 100
    ) / 100;

  const updateRule = (idx: number, patch: Partial<SplitRuleItem>) => {
    setDraftRules((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const addRuleSlot = () => {
    if (draftRules.length >= 6) return;
    setDraftRules((prev) => [
      ...prev,
      {
        category: 'EMERGENCY',
        title: 'Cadangan Darurat Keluarga',
        recipient_name: 'Keluarga Utama',
        bank_or_ewallet_name: 'BNI',
        account_number: '0192837465',
        percentage_share: 10,
      },
    ]);
  };

  const removeRuleSlot = (idx: number) => {
    if (draftRules.length <= 1) return;
    setDraftRules((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (totalPct !== 100) {
      setFeedback({
        ok: false,
        text: `Total persentase seluruh pos wajib tepat 100% (saat ini ${totalPct}%).`,
      });
      return;
    }

    if (!/^[0-9]{6}$/.test(pin)) {
      setFeedback({ ok: false, text: 'Masukkan PIN Transaksi 6 digit yang valid.' });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/splits', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pin,
          rules: draftRules.map((r) => ({
            category: r.category,
            title: r.title,
            recipient_name: r.recipient_name,
            bank_or_ewallet_name: r.bank_or_ewallet_name,
            account_number: r.account_number,
            beneficiary_user_id: r.beneficiary_user_id ?? null,
            percentage_share: Number(r.percentage_share),
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          ok: false,
          text: data.message ?? 'Gagal menyimpan aturan Smart Purpose Auto-Split.',
        });
        return;
      }

      setFeedback({
        ok: true,
        text: 'Konfigurasi rekening keluarga Smart Purpose Auto-Split berhasil diperbarui.',
      });
      await onRefreshData();
    } catch {
      setFeedback({ ok: false, text: 'Tidak dapat menghubungi server Auto-Split.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Rule Editor */}
      <LiquidGlassCard as="section" refract={false} className="p-5 sm:p-6 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[var(--ku-text-primary)]">
              Konfigurasi Smart Purpose Auto-Split
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ku-text-secondary)]">
              Tentukan pos rekening keluarga di Indonesia. Total alokasi wajib tepat 100%.
            </p>
          </div>

          <span
            className={`rounded-lg px-3 py-1 font-mono text-xs font-bold ${
              totalPct === 100
                ? 'bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                : 'bg-[var(--ku-danger-soft)] text-[var(--ku-danger-text)]'
            }`}
          >
            Total: {totalPct}% / 100%
          </span>
        </div>

        <form onSubmit={handleSaveRules} className="mt-5 space-y-4">
          {draftRules.map((rule, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/80 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[var(--ku-accent-text)]">
                  POS KELUARGA #{idx + 1}
                </span>
                {draftRules.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRuleSlot(idx)}
                    className="min-h-[44px] rounded-lg px-2.5 text-xs font-semibold text-[var(--ku-danger-text)] hover:underline"
                  >
                    Hapus Pos
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor={`split-cat-${idx}`}
                    className="block text-[11px] font-semibold text-[var(--ku-text-muted)]"
                  >
                    Kategori
                  </label>
                  <select
                    id={`split-cat-${idx}`}
                    value={rule.category}
                    onChange={(e) =>
                      updateRule(idx, { category: e.target.value as SplitCategory })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-2.5 text-xs text-[var(--ku-text-primary)]"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`split-title-${idx}`}
                    className="block text-[11px] font-semibold text-[var(--ku-text-muted)]"
                  >
                    Nama Pos Anggaran
                  </label>
                  <input
                    id={`split-title-${idx}`}
                    type="text"
                    required
                    value={rule.title}
                    onChange={(e) => updateRule(idx, { title: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-3 text-xs text-[var(--ku-text-primary)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`split-pct-${idx}`}
                    className="block text-[11px] font-semibold text-[var(--ku-text-muted)]"
                  >
                    Persentase (%)
                  </label>
                  <input
                    id={`split-pct-${idx}`}
                    type="number"
                    min={1}
                    max={100}
                    step="0.01"
                    required
                    value={rule.percentage_share}
                    onChange={(e) =>
                      updateRule(idx, { percentage_share: Number(e.target.value) })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-3 font-mono text-xs font-bold text-[var(--ku-text-primary)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor={`split-rec-${idx}`}
                    className="block text-[11px] font-semibold text-[var(--ku-text-muted)]"
                  >
                    Nama Penerima
                  </label>
                  <input
                    id={`split-rec-${idx}`}
                    type="text"
                    required
                    value={rule.recipient_name}
                    onChange={(e) => updateRule(idx, { recipient_name: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-3 text-xs text-[var(--ku-text-primary)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`split-bank-${idx}`}
                    className="block text-[11px] font-semibold text-[var(--ku-text-muted)]"
                  >
                    Bank / E-Wallet
                  </label>
                  <input
                    id={`split-bank-${idx}`}
                    type="text"
                    required
                    value={rule.bank_or_ewallet_name}
                    onChange={(e) =>
                      updateRule(idx, { bank_or_ewallet_name: e.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-3 text-xs text-[var(--ku-text-primary)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`split-acc-${idx}`}
                    className="block text-[11px] font-semibold text-[var(--ku-text-muted)]"
                  >
                    Nomor Rekening
                  </label>
                  <input
                    id={`split-acc-${idx}`}
                    type="text"
                    required
                    value={rule.account_number}
                    onChange={(e) => updateRule(idx, { account_number: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-elevated)] px-3 font-mono text-xs text-[var(--ku-text-primary)]"
                  />
                </div>
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={addRuleSlot}
              disabled={draftRules.length >= 6}
              className="min-h-[44px] rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-4 text-xs font-semibold text-[var(--ku-text-primary)] hover:border-[var(--ku-border-strong)] disabled:opacity-50"
            >
              + Tambah Pos Rekening
            </button>

            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label
                  htmlFor="split-save-pin"
                  className="block text-[11px] font-semibold text-[var(--ku-text-muted)]"
                >
                  PIN Otorisasi (6 Digit)
                </label>
                <input
                  id="split-save-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  className="mt-1 min-h-[44px] w-36 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 font-mono text-xs tracking-widest text-[var(--ku-text-primary)]"
                />
              </div>

              <button
                type="submit"
                disabled={saving || totalPct !== 100}
                className="min-h-[44px] rounded-xl bg-[var(--ku-accent-solid)] px-5 text-xs font-bold text-[var(--ku-accent-on-solid)] hover:bg-[var(--ku-accent-solid-hover)] disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan Aturan 100%'}
              </button>
            </div>
          </div>

          {feedback && (
            <p
              role={feedback.ok ? 'status' : 'alert'}
              className={`rounded-xl px-4 py-3 text-xs font-medium ${
                feedback.ok
                  ? 'bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                  : 'bg-[var(--ku-danger-soft)] text-[var(--ku-danger-text)]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </form>
      </LiquidGlassCard>

      {/* Recent Auto-Split Distributions History */}
      <LiquidGlassCard as="section" className="p-5 sm:p-6 xl:col-span-5">
        <h2 className="text-base font-bold text-[var(--ku-text-primary)]">
          Riwayat Pencairan Pos Keluarga
        </h2>
        <p className="mt-0.5 text-xs text-[var(--ku-text-muted)]">
          Catatan distribusi otomatis setiap kali pesanan P2P berhasil diselesaikan.
        </p>

        {distributions.length === 0 ? (
          <p className="mt-4 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-4 text-xs text-[var(--ku-text-secondary)]">
            Belum ada riwayat distribusi Auto-Split pada akun ini.
          </p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {distributions.slice(0, 10).map((d) => (
              <li
                key={d.id}
                className="rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/75 p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--ku-text-primary)]">
                    {d.title} ({d.percentage_share}%)
                  </span>
                  <span className="font-mono font-bold text-[var(--ku-accent-text)]">
                    +Rp {d.allocated_idr_amount.toLocaleString('id-ID')}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-[var(--ku-text-muted)]">
                  {d.recipient_name} • {d.bank_or_ewallet_name} ({d.account_number})
                </p>
              </li>
            ))}
          </ul>
        )}
      </LiquidGlassCard>
    </div>
  );
}
