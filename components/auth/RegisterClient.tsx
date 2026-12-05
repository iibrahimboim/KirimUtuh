'use client';

import { AuthPageFrame } from '@/components/auth/AuthPageFrame';
import { LiquidGlassCard } from '@/components/ui/LiquidGlassCard';
import { sanitizeNextPath } from '@/lib/utils/navigation';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { useState } from 'react';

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
] as const;

export function RegisterClient() {
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'), '/dashboard');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<'sender' | 'seeker' | 'beneficiary'>('sender');
  const [countryCode, setCountryCode] = useState('ID');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loginHref =
    nextPath !== '/dashboard'
      ? `/login?next=${encodeURIComponent(nextPath)}`
      : '/login';

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedPin = pin.trim();
    if (trimmedPin.length > 0 && !/^[0-9]{6}$/.test(trimmedPin)) {
      setErrorMessage('PIN transaksi wajib terdiri dari tepat 6 digit angka (atau kosongkan terlebih dahulu).');
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          role,
          countryCode,
          pin: trimmedPin.length === 6 ? trimmedPin : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (data.code === 'SIGNIN_AFTER_SIGNUP_REQUIRED') {
          window.location.assign(loginHref);
          return;
        }
        setErrorMessage(data.message ?? 'Pendaftaran akun gagal diproses.');
        setSubmitting(false);
        return;
      }

      window.location.assign(nextPath);
    } catch {
      setErrorMessage('Tidak dapat menghubungi server pendaftaran. Periksa koneksi Anda.');
      setSubmitting(false);
    }
  };

  return (
    <AuthPageFrame>
      <div className="w-full max-w-xl">
        <LiquidGlassCard className="p-6 sm:p-8">
          <div className="mb-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--ku-accent-text)]">
              Pembukaan Akun Multi-Valas
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-3xl">
              Daftar Akun KirimUtuh
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ku-text-secondary)]">
              Setiap akun baru otomatis mendapatkan 7 dompet mata uang (IDR, USD, JPY, SGD, MYR, EUR, SAR) dengan perlindungan Escrow ACID.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="reg-full-name"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Nama Lengkap
              </label>
              <input
                id="reg-full-name"
                name="fullName"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
                disabled={submitting}
                placeholder="Contoh: Raka Pratama"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 text-sm text-[var(--ku-text-primary)] placeholder:text-[var(--ku-text-muted)]"
              />
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Alamat Email
              </label>
              <input
                id="reg-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                disabled={submitting}
                placeholder="nama@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 text-sm text-[var(--ku-text-primary)] placeholder:text-[var(--ku-text-muted)]"
              />
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Kata Sandi Baru (Minimal 8 Karakter)
              </label>
              <div className="relative mt-1.5 flex items-center">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  disabled={submitting}
                  placeholder="Minimal 8 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] pl-3.5 pr-12 text-sm text-[var(--ku-text-primary)] placeholder:text-[var(--ku-text-muted)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute right-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--ku-text-muted)] hover:text-[var(--ku-text-primary)]"
                >
                  {showPassword ? (
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="1" y1="1" x2="23" y2="23" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" strokeLinecap="round" strokeLinejoin="round" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="reg-role"
                  className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
                >
                  Peran Utama Akun
                </label>
                <select
                  id="reg-role"
                  name="role"
                  disabled={submitting}
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'sender' | 'seeker' | 'beneficiary')}
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-sm text-[var(--ku-text-primary)]"
                >
                  <option value="sender">Pengirim Valas (PMI / Freelancer)</option>
                  <option value="seeker">Pencari Valas (Pelajar / Umrah / UMKM)</option>
                  <option value="beneficiary">Penerima Keluarga Domestik</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="reg-country"
                  className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
                >
                  Negara Domisili
                </label>
                <select
                  id="reg-country"
                  name="countryCode"
                  autoComplete="country"
                  disabled={submitting}
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-sm text-[var(--ku-text-primary)]"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-pin"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                PIN Transaksi 6 Digit (Opsional, dapat diatur di menu Profil)
              </label>
              <div className="relative mt-1.5 flex items-center">
                <input
                  id="reg-pin"
                  name="pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="off"
                  enterKeyHint="done"
                  disabled={submitting}
                  placeholder="6 digit angka untuk otorisasi Escrow"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] pl-3.5 pr-12 font-mono text-sm tracking-widest text-[var(--ku-text-primary)] placeholder:font-sans placeholder:tracking-normal placeholder:text-[var(--ku-text-muted)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  className="absolute right-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--ku-text-muted)] hover:text-[var(--ku-text-primary)]"
                >
                  <span className="font-mono text-[11px] font-semibold">
                    {showPin ? 'Tutup' : 'Lihat'}
                  </span>
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--ku-danger-text)]/35 bg-[var(--ku-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--ku-danger-text)]"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--ku-accent-solid)] px-4 text-sm font-bold text-[var(--ku-accent-on-solid)] shadow-sm transition-colors hover:bg-[var(--ku-accent-solid-hover)] disabled:opacity-60"
            >
              {submitting ? 'Membuat Akun & 7 Dompet Valas...' : 'Buat Akun & Mulai Transaksi'}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ku-border)] pt-4 text-sm">
            <span className="text-[var(--ku-text-secondary)]">Sudah memiliki akun terdaftar?</span>
            <Link
              href={loginHref}
              className="inline-flex min-h-[44px] items-center rounded-lg px-2 font-bold text-[var(--ku-accent-text)] underline-offset-4 hover:underline"
            >
              Masuk ke Akun
            </Link>
          </div>
        </LiquidGlassCard>
      </div>
    </AuthPageFrame>
  );
}
