'use client';

import { AuthPageFrame } from '@/components/auth/AuthPageFrame';
import { LiquidGlassCard } from '@/components/ui/LiquidGlassCard';
import { sanitizeNextPath } from '@/lib/utils/navigation';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { useState } from 'react';

const DEMO_PERSONAS = [
  {
    id: 'sender',
    name: 'Budi Santoso',
    badge: 'Pengirim Valas',
    detail: 'PMI Tokyo / Freelancer Global (Saldo USD, JPY, SGD + Auto-Split 50/30/20)',
  },
  {
    id: 'seeker1',
    name: 'Nadia Putri',
    badge: 'Pencari Valas',
    detail: 'Pelajar S2 Luar Negeri (Siap tukar IDR ke USD & EUR pada kurs tengah)',
  },
  {
    id: 'seeker2',
    name: 'Hendra Wijaya',
    badge: 'UMKM & Umrah',
    detail: 'Importir & Jemaah Umrah (Likuiditas IDR untuk koridor SAR, JPY, MYR)',
  },
  {
    id: 'beneficiary',
    name: 'Ibu Siti Aminah',
    badge: 'Keluarga Penerima',
    detail: 'Penerima Domestik Pos Kebutuhan Pokok (50% distribusi otomatis)',
  },
  {
    id: 'admin',
    name: 'Administrator',
    badge: 'Audit Sistem',
    detail: 'Pemantau Invarian Buku Besar ACID & Log Keamanan PIN',
  },
] as const;

export function LoginClient() {
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'), '/dashboard');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoadingId, setDemoLoadingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const registerHref =
    nextPath !== '/dashboard'
      ? `/register?next=${encodeURIComponent(nextPath)}`
      : '/register';

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMessage(data.message ?? 'Email atau kata sandi tidak sesuai.');
        setSubmitting(false);
        return;
      }

      window.location.assign(nextPath);
    } catch {
      setErrorMessage('Tidak dapat menghubungi server autentikasi. Periksa koneksi Anda.');
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (personaId: string) => {
    setErrorMessage(null);
    setDemoLoadingId(personaId);

    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona: personaId }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMessage(data.message ?? 'Gagal membuka sesi akun demo.');
        setDemoLoadingId(null);
        return;
      }

      window.location.assign(nextPath);
    } catch {
      setErrorMessage('Gagal menghubungi server sesi demo.');
      setDemoLoadingId(null);
    }
  };

  const isBusy = submitting || demoLoadingId !== null;

  return (
    <AuthPageFrame>
      <div className="grid w-full max-w-4xl grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Primary Sign-In Card (1 Liquid Glass focal container per R-10) */}
        <LiquidGlassCard className="p-6 sm:p-8 lg:col-span-7">
          <div className="mb-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--ku-accent-text)]">
              Gerbang Sesi Terverifikasi
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--ku-text-primary)] sm:text-3xl">
              Masuk ke Ruang Transaksi
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ku-text-secondary)]">
              Masuk terlebih dahulu untuk mengakses dompet multi-valas, antrean P2P 0% spread, dan pengaturan Auto-Split keluarga.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Alamat Email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                disabled={isBusy}
                placeholder="nama@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3.5 text-sm text-[var(--ku-text-primary)] placeholder:text-[var(--ku-text-muted)]"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-[var(--ku-text-secondary)]"
              >
                Kata Sandi
              </label>
              <div className="relative mt-1.5 flex items-center">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  disabled={isBusy}
                  placeholder="Masukkan kata sandi akun"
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
              disabled={isBusy}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--ku-accent-solid)] px-4 text-sm font-bold text-[var(--ku-accent-on-solid)] shadow-sm transition-colors hover:bg-[var(--ku-accent-solid-hover)] disabled:opacity-60"
            >
              {submitting ? 'Memverifikasi Sesi...' : 'Masuk & Buka Dashboard'}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ku-border)] pt-4 text-sm">
            <span className="text-[var(--ku-text-secondary)]">Belum punya akun?</span>
            <Link
              href={registerHref}
              className="inline-flex min-h-[44px] items-center rounded-lg px-2 font-bold text-[var(--ku-accent-text)] underline-offset-4 hover:underline"
            >
              Belum punya akun? Daftar
            </Link>
          </div>
        </LiquidGlassCard>

        {/* Manual Demo Persona Panel for Jury Evaluation (solid surface, explicit click only) */}
        <section
          aria-labelledby="demo-access-heading"
          className="obsidian-surface rounded-2xl p-5 sm:p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="demo-access-heading"
              className="text-base font-bold tracking-tight text-[var(--ku-text-primary)]"
            >
              Akses Demo Evaluasi
            </h2>
            <span className="rounded-md border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ku-cyan-text)]">
              PIN: 123456
            </span>
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ku-text-secondary)]">
            Pilih salah satu aktor ekosistem di bawah ini untuk langsung menguji saldo simulasi, pencocokan P2P, dan pembagian rekening keluarga.
          </p>

          <div className="mt-4 space-y-2.5">
            {DEMO_PERSONAS.map((persona) => {
              const loadingThis = demoLoadingId === persona.id;
              return (
                <button
                  key={persona.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleDemoLogin(persona.id)}
                  className="flex min-h-[56px] w-full flex-col justify-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)]/75 px-3.5 py-2.5 text-left transition-colors hover:border-[var(--ku-border-strong)] hover:bg-[var(--ku-accent-soft)] disabled:opacity-60"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--ku-text-primary)]">
                      {persona.name}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[var(--ku-accent-text)]">
                      {loadingThis ? 'Membuka...' : persona.badge}
                    </span>
                  </div>
                  <span className="mt-0.5 text-[11px] leading-snug text-[var(--ku-text-muted)]">
                    {persona.detail}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </AuthPageFrame>
  );
}
