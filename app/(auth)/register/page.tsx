import { RegisterClient } from '@/components/auth/RegisterClient';
import type { Metadata } from 'next';
import React, { Suspense } from 'react';

export const metadata: Metadata = {
  title: 'Daftar Akun Baru | KirimUtuh P2P Remittance',
  description:
    'Buka akun KirimUtuh gratis dengan 7 dompet valas otomatis, proteksi Escrow ACID, dan Smart Purpose Auto-Split.',
};

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--ku-bg)]" />}>
      <RegisterClient />
    </Suspense>
  );
}
