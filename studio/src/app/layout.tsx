import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  // A page's own title becomes "Its title · Mandrii Studio".
  title: { template: '%s · Mandrii Studio', default: 'Mandrii Studio' },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-border bg-muted">
          <Link className="inline-block px-4 py-3 font-semibold text-foreground no-underline" href="/">
            Mandrii Studio
          </Link>
        </header>
        <main className="mx-auto max-w-240 p-4">{children}</main>
      </body>
    </html>
  );
}
