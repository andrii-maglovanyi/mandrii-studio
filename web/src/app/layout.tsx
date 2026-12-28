import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  // A page's own title becomes "Its title · Mandrii"; pages without one get "Mandrii".
  title: { template: '%s · Mandrii', default: 'Mandrii' },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header>
          <Link href="/">Mandrii</Link>
        </header>
        {children}
      </body>
    </html>
  );
}
