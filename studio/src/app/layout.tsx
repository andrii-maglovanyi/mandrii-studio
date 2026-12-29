import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Rail } from './rail.tsx';

export const metadata: Metadata = {
  // A page's own title becomes "Its title · Mandrii Studio".
  title: { template: '%s · Mandrii Studio', default: 'Mandrii Studio' },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {/* The rail, then the page: each page brings its own <main> (design.md §7). */}
        <div className="flex min-h-dvh">
          <Rail />
          <div className="flex min-w-0 flex-1">{children}</div>
        </div>
      </body>
    </html>
  );
}
