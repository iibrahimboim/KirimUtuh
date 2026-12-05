'use client';

import type {
  SecurityAuditLogItem,
  WalletSummary,
} from '@/components/dashboard/types';
import { LiquidGlassCard } from '@/components/ui/LiquidGlassCard';
import type { UserProfile } from '@/lib/types/domain';
import React, { useEffect, useState } from 'react';

interface ProfilePanelProps {
  user: UserProfile | null;
  walletSummary: WalletSummary;
  completedSettlements: number;
  cumulativeSavedIdr: number;
  securityLogs: SecurityAuditLogItem[];
  loggingOut: boolean;
  onRefreshData: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const COUNTRY_OPTIONS = [
  { code: 'ID', label: 'Indonesia (ID)' },
  { code: 'JP', label: 'Jepang (JP)' },
  { code: 'SG', label: 'Singapura (SG)' },
  { code: 'MY', label: 'Malaysia (MY)' },
  { code: 'SA', label: 'Arab Saudi (SA)' },
  { code: 'US', label: 'Amerika Serikat (US)' },
  { code: 'DE', label: 'Jerman (DE)' },
  { code: 'NL', label: 'Belanda (NL)' },
  { code: 'AU', label: 'Australia (AU)' },
  { code: 'KR', label: 'Korea Selatan (KR)' },
  { code: 'AE', label: 'Uni Emirat Arab (AE)' },
  { code: 'HK', label: 'Hong Kong (HK)' },
  { code: 'TW', label: 'Taiwan (TW)' },
] as const;

const ROLE_LABELS: Record<UserProfile['role'], string> = {
  sender: 'Pengirim Valas (PMI / Freelancer)',
  seeker: 'Pencari Valas (Pelajar / Umrah / UMKM)',
  beneficiary: 'Keluarga Penerima Domestik',
  admin: 'Administrator Sistem',
};

const EVENT_LABELS: Record<string, string> = {
  ACCOUNT_REGISTERED: 'Pembukaan Akun Baru',
  PROFILE_UPDATED: 'Pembaruan Identitas Profil',
  PIN_SET: 'Konfigurasi PIN 6 Digit',
  PIN_UPDATED: 'Pembaruan PIN 6 Digit',
  PIN_VERIFIED: 'Verifikasi PIN Berhasil',
  PIN_FAILED: 'Percobaan PIN Tidak Sesuai',
  PIN_LOCKED: 'Kunci Sementara Proteksi Brute-Force',
};

export function ProfilePanel({
  user,
  walletSummary,
  completedSettlements,
  cumulativeSavedIdr,
  securityLogs,
  loggingOut,
  onRefreshData,
  onLogout,
}: ProfilePanelProps) {
  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [countryCode, setCountryCode] = useState(user?.country_code ?? 'ID');
  const [role, setRole] = useState<'sender' | 'seeker' | 'beneficiary'>(
    user?.role && user.role !== 'admin' ? user.role : 'sender'
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [showPins, setShowPins] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [pinFeedback, setPinFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [refreshingLogs, setRefreshingLogs] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name);
    setCountryCode(user.country_code || 'ID');
    if (user.role !== 'admin') {
      setRole(user.role);
    }
  }, [user]);

  if (!user) {
    return (
      <LiquidGlassCard className="p-6">
        <p className="text-sm text-[var(--ku-text-secondary)]">
          Memuat profil pengguna terautentikasi...
        </p>
      </LiquidGlassCard>
    );
  }

  const initials = user.full_name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleSaveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setProfileFeedback(null);
    setSavingProfile(true);

    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          countryCode,
          role: user.role === 'admin' ? undefined : role,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setProfileFeedback({
          ok: false,
          text: data.message ?? 'Gagal menyimpan perubahan profil.',
        });
        return;
      }

      await onRefreshData();
      setProfileFeedback({
        ok: true,
        text: 'Identitas dan preferensi profil berhasil diperbarui.',
      });
    } catch {
      setProfileFeedback({
        ok: false,
        text: 'Tidak dapat menghubungi server profil.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPinFeedback(null);

    if (!/^[0-9]{6}$/.test(newPin)) {
      setPinFeedback({
        ok: false,
        text: 'PIN baru wajib terdiri dari tepat 6 digit angka.',
      });
      return;
    }

    if (user.has_pin && !/^[0-9]{6}$/.test(currentPin)) {
      setPinFeedback({
        ok: false,
        text: 'Masukkan 6 digit PIN saat ini untuk verifikasi perubahan.',
      });
      return;
    }

    setSavingPin(true);
    try {
      const res = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPin: user.has_pin ? currentPin : undefined,
          newPin,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setPinFeedback({
          ok: false,
          text: data.message ?? 'Gagal memperbarui PIN transaksi.',
        });
        return;
      }

      setCurrentPin('');
      setNewPin('');
      await onRefreshData();
      setPinFeedback({
        ok: true,
        text: user.has_pin
          ? 'PIN Transaksi 6 digit berhasil diperbarui.'
          : 'PIN Transaksi 6 digit berhasil diaktifkan. Akun siap mengeksekusi Escrow P2P.',
      });
    } catch {
      setPinFeedback({
        ok: false,
        text: 'Tidak dapat menghubungi layanan keamanan PIN.',
      });
    } finally {
      setSavingPin(false);
    }
  };

  const handleManualRefreshLogs = async () => {
    setRefreshingLogs(true);
    try {
      await onRefreshData();
    } finally {
      setRefreshingLogs(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Identity & Portfolio Summary Card */}
      <LiquidGlassCard className="p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <div
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[var(--ku-border-strong)] font-mono text-lg font-bold text-white shadow-sm"
              style={{
                background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
              }}
            >
              {initials || 'KU'}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-xl">
                  {user.full_name}
                </h2>
                <span className="rounded-md border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ku-accent-text)]">
                  {user.is_verified ? 'Terverifikasi' : 'Standar'}
                </span>
              </div>

              <p className="mt-0.5 truncate font-mono text-xs text-[var(--ku-text-secondary)]">
                {user.email}
              </p>

              <p className="mt-1 text-xs text-[var(--ku-text-muted)]">
                {ROLE_LABELS[user.role]} • Negara {user.country_code} • Terdaftar sejak{' '}
                {new Date(user.created_at).toLocaleDateString('id-ID', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={onLogout}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--ku-danger-text)]/35 bg-[var(--ku-danger-soft)] px-4 text-xs font-bold text-[var(--ku-danger-text)] transition-colors hover:border-[var(--ku-danger-text)] disabled:opacity-60"
          >
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{loggingOut ? 'Mengakhiri Sesi...' : 'Keluar dari Akun'}</span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[var(--ku-border)] pt-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/70 p-3.5">
            <p className="text-xs text-[var(--ku-text-muted)]">Valuasi Portofolio Ekuivalen</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-[var(--ku-text-primary)]">
              Rp {walletSummary.total_portfolio_valuation_idr.toLocaleString('id-ID')}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/70 p-3.5">
            <p className="text-xs text-[var(--ku-text-muted)]">Status Otorisasi PIN 6 Digit</p>
            <p className="mt-1 font-mono text-sm font-bold text-[var(--ku-accent-text)]">
              {user.has_pin ? 'Aktif & Terenkripsi' : 'Belum Dikonfigurasi'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/70 p-3.5">
            <p className="text-xs text-[var(--ku-text-muted)]">Total Penghematan vs Bank</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-[var(--ku-cyan-text)]">
              Rp {cumulativeSavedIdr.toLocaleString('id-ID')} ({completedSettlements} resi)
            </p>
          </div>
        </div>
      </LiquidGlassCard>

      {/* Profile Edit + 6-Digit PIN Security Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <LiquidGlassCard className="p-5 sm:p-6 lg:col-span-7">
          <h3 className="text-base font-bold tracking-tight text-[var(--ku-text-primary)]">
            Pengaturan Identitas &amp; Peran Akun
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ku-text-secondary)]">
            Perbarui nama tampilan, domisili koridor remitansi, dan peran utama akun Anda pada buku besar KirimUtuh.
          </p>

          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="profile-full-name"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Nama Lengkap
              </label>
              <input
                id="profile-full-name"
                name="fullName"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 text-sm text-[var(--ku-text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-email-readonly"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Email Akun (Terkunci untuk Integritas Audit)
              </label>
              <input
                id="profile-email-readonly"
                type="email"
                readOnly
                disabled
                value={user.email}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/50 px-3.5 font-mono text-xs text-[var(--ku-text-muted)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-country"
                  className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
                >
                  Negara Domisili
                </label>
                <select
                  id="profile-country"
                  name="countryCode"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-sm text-[var(--ku-text-primary)]"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="profile-role"
                  className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
                >
                  Peran Ekosistem
                </label>
                {user.role === 'admin' ? (
                  <input
                    id="profile-role"
                    type="text"
                    readOnly
                    disabled
                    value="Administrator Sistem"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/50 px-3 text-xs font-semibold text-[var(--ku-text-muted)]"
                  />
                ) : (
                  <select
                    id="profile-role"
                    name="role"
                    value={role}
                    onChange={(e) =>
                      setRole(e.target.value as 'sender' | 'seeker' | 'beneficiary')
                    }
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-sm text-[var(--ku-text-primary)]"
                  >
                    <option value="sender">Pengirim Valas (PMI / Freelancer)</option>
                    <option value="seeker">Pencari Valas (Pelajar / Umrah / UMKM)</option>
                    <option value="beneficiary">Keluarga Penerima Domestik</option>
                  </select>
                )}
              </div>
            </div>

            {profileFeedback && (
              <p
                role={profileFeedback.ok ? 'status' : 'alert'}
                className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                  profileFeedback.ok
                    ? 'border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                    : 'border border-[var(--ku-danger-text)]/35 bg-[var(--ku-danger-soft)] text-[var(--ku-danger-text)]'
                }`}
              >
                {profileFeedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--ku-accent-solid)] px-5 text-xs font-bold text-[var(--ku-accent-on-solid)] transition-colors hover:bg-[var(--ku-accent-solid-hover)] disabled:opacity-60"
            >
              {savingProfile ? 'Menyimpan Perubahan...' : 'Simpan Perubahan Profil'}
            </button>
          </form>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold tracking-tight text-[var(--ku-text-primary)]">
              Keamanan PIN Transaksi 6 Digit
            </h3>
            <span className="rounded-md border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ku-indigo-text)]">
              BCRYPT + RLS
            </span>
          </div>

          <p className="mt-1 text-xs leading-relaxed text-[var(--ku-text-secondary)]">
            Wajib digunakan setiap mengunci dana Escrow P2P dan mengubah porsi rekening Auto-Split. Maksimal 5 salah input sebelum kunci otomatis 15 menit.
          </p>

          <div className="mt-3 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/75 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--ku-text-muted)]">Percobaan Gagal Saat Ini</span>
              <span className="font-mono font-bold text-[var(--ku-text-primary)]">
                {user.failed_pin_attempts} / 5
              </span>
            </div>
            {user.pin_locked_until && new Date(user.pin_locked_until) > new Date() && (
              <p className="mt-1.5 font-mono text-[11px] text-[var(--ku-danger-text)]">
                Terkunci sementara hingga{' '}
                {new Date(user.pin_locked_until).toLocaleTimeString('id-ID')}
              </p>
            )}
          </div>

          <form onSubmit={handleSavePin} className="mt-4 space-y-3.5">
            {user.has_pin && (
              <div>
                <label
                  htmlFor="profile-current-pin"
                  className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
                >
                  PIN 6 Digit Saat Ini
                </label>
                <input
                  id="profile-current-pin"
                  type={showPins ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="off"
                  required
                  placeholder="Masukkan PIN aktif"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 font-mono text-sm tracking-widest text-[var(--ku-text-primary)] placeholder:font-sans placeholder:tracking-normal"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="profile-new-pin"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                {user.has_pin ? 'PIN 6 Digit Baru' : 'Buat PIN 6 Digit Baru'}
              </label>
              <div className="relative mt-1.5 flex items-center">
                <input
                  id="profile-new-pin"
                  type={showPins ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="off"
                  required
                  placeholder="6 digit angka"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] pl-3.5 pr-16 font-mono text-sm tracking-widest text-[var(--ku-text-primary)] placeholder:font-sans placeholder:tracking-normal"
                />
                <button
                  type="button"
                  onClick={() => setShowPins((prev) => !prev)}
                  aria-label={showPins ? 'Sembunyikan angka PIN' : 'Tampilkan angka PIN'}
                  className="absolute right-1 inline-flex min-h-[44px] min-w-[52px] items-center justify-center rounded-lg font-mono text-[11px] font-semibold text-[var(--ku-text-muted)] hover:text-[var(--ku-text-primary)]"
                >
                  {showPins ? 'Tutup' : 'Lihat'}
                </button>
              </div>
            </div>

            {pinFeedback && (
              <p
                role={pinFeedback.ok ? 'status' : 'alert'}
                className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                  pinFeedback.ok
                    ? 'border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                    : 'border border-[var(--ku-danger-text)]/35 bg-[var(--ku-danger-soft)] text-[var(--ku-danger-text)]'
                }`}
              >
                {pinFeedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={savingPin}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--ku-accent-solid)] px-4 text-xs font-bold text-[var(--ku-accent-on-solid)] transition-colors hover:bg-[var(--ku-accent-solid-hover)] disabled:opacity-60"
            >
              {savingPin
                ? 'Memproses Enkripsi PIN...'
                : user.has_pin
                  ? 'Perbarui PIN Keamanan'
                  : 'Aktifkan PIN 6 Digit'}
            </button>
          </form>
        </LiquidGlassCard>
      </div>

      {/* Security Audit Log Table */}
      <LiquidGlassCard className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold tracking-tight text-[var(--ku-text-primary)]">
              Rekam Jejak Keamanan Akun
            </h3>
            <p className="mt-0.5 text-xs text-[var(--ku-text-secondary)]">
              Catatan langsung dari tabel PostgreSQL <code className="font-mono">security_audit_logs</code> khusus milik sesi Anda.
            </p>
          </div>

          <button
            type="button"
            disabled={refreshingLogs}
            onClick={handleManualRefreshLogs}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 text-xs font-semibold text-[var(--ku-text-primary)] hover:border-[var(--ku-border-strong)] disabled:opacity-60"
          >
            {refreshingLogs ? 'Memuat...' : 'Segarkan Log'}
          </button>
        </div>

        {securityLogs.length === 0 ? (
          <div className="mt-4 rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/60 p-6 text-center text-xs text-[var(--ku-text-muted)]">
            Belum ada aktivitas keamanan yang tercatat untuk akun ini.
          </div>
        ) : (
          <div className="ku-table-region mt-4">
            <table className="ku-stackable text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--ku-border)] bg-[var(--ku-bg-elevated)]/90 font-mono text-[11px] text-[var(--ku-text-muted)]">
                  <th className="px-3 py-2.5">WAKTU</th>
                  <th className="px-3 py-2.5">AKTIVITAS</th>
                  <th className="px-3 py-2.5">TINGKAT</th>
                  <th className="px-3 py-2.5">RINCIAN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ku-border)]">
                {securityLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--ku-bg-subtle)]/40">
                    <td
                      data-label="Waktu"
                      className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[var(--ku-text-secondary)]"
                    >
                      {new Date(log.created_at).toLocaleString('id-ID')}
                    </td>
                    <td
                      data-label="Aktivitas"
                      className="px-3 py-2.5 font-semibold text-[var(--ku-text-primary)]"
                    >
                      {EVENT_LABELS[log.event_type] ?? log.event_type}
                    </td>
                    <td data-label="Tingkat" className="px-3 py-2.5">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                          log.severity === 'INFO'
                            ? 'bg-[var(--ku-accent-soft)] text-[var(--ku-accent-text)]'
                            : 'bg-[var(--ku-danger-soft)] text-[var(--ku-danger-text)]'
                        }`}
                      >
                        {log.severity}
                      </span>
                    </td>
                    <td
                      data-label="Rincian"
                      className="px-3 py-2.5 font-mono text-[11px] text-[var(--ku-text-muted)]"
                    >
                      {Object.keys(log.details ?? {}).length > 0
                        ? JSON.stringify(log.details)
                        : 'Otorisasi terverifikasi'}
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
