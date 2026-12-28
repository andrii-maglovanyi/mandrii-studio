import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './globals.css';
import styles from './layout.module.css';

export const metadata: Metadata = {
  // A page's own title becomes "Its title · Mandrii Studio".
  title: { template: '%s · Mandrii Studio', default: 'Mandrii Studio' },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className={styles.header}>
          <Link href="/">Mandrii Studio</Link>
        </header>
        <main className={styles.main}>{children}</main>
      </body>
    </html>
  );
}
