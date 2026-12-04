import { KirimUtuhMark } from '@/components/brand/KirimUtuhMark';
import { source } from '@/lib/source';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import type { ReactNode } from 'react';

export default function DocsRootLayout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout
      tree={source.pageTree}
      nav={{
        title: <KirimUtuhMark />,
        url: '/',
      }}
      links={[
        {
          text: 'Halaman Utama',
          url: '/',
        },
        {
          text: 'Live Kurs & P2P',
          url: '/#live-kurs',
        },
      ]}
    >
      {children}
    </DocsLayout>
  );
}
