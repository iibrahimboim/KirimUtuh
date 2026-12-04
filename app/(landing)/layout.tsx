import type { ReactNode } from 'react';

export default function LandingGroupLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <div className="min-h-screen bg-[var(--ku-bg)] text-[var(--ku-text-primary)]">{children}</div>;
}
