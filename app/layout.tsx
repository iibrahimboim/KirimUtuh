import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './globals.css';
import { SmoothScrollProvider } from '@/components/motion/SmoothScrollProvider';
import { RootProvider } from 'fumadocs-ui/provider/next';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'KirimUtuh | P2P Remittance 0% Spread & Smart Purpose Auto-Split',
  description:
    'Platform pertukaran valuta asing Peer-to-Peer berbasis nilai tukar tengah 0% spread dengan penguncian Escrow PostgreSQL dan distribusi otomatis rekening keluarga.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className="min-h-screen flex flex-col font-sans antialiased">
        <RootProvider
          theme={{
            defaultTheme: 'dark',
            enableSystem: false,
            attribute: 'class',
            disableTransitionOnChange: false,
          }}
        >
          <SmoothScrollProvider>{children}</SmoothScrollProvider>
        </RootProvider>
      </body>
    </html>
  );
}
