import { LoginClient } from '@/components/auth/LoginClient';
import type { Metadata } from 'next';
import React, { Suspense } from 'react';

export const metadata: Metadata = {
  title: 'Masuk Akun | KirimUtuh P2P Remittance',
  description:
    'Masuk ke ruang transaksi KirimUtuh untuk pertukaran valuta asing P2P 0% spread dan distribusi otomatis rekening keluarga.',
};

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--ku-bg)]" />}>
      <LoginClient />
    </Suspense>
  );
}
