import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { parseTheme, themeCookieName } from '../theme/choice.ts';
import { ThemeProvider } from '../theme/theme-provider.tsx';
import './globals.css';
import { NavigationGuardProvider } from './navigation-guard.tsx';
import { Rail } from './rail.tsx';

export const metadata: Metadata = {
  // A page's own title becomes "Its title · Mandrii Studio".
  title: { template: '%s · Mandrii Studio', default: 'Mandrii Studio' },
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // The owner's theme is in the HTML from the first byte, so the first paint has the right
  // colours (add-studio-theme-toggle design.md §1). System is no attribute.
  const theme = parseTheme((await cookies()).get(themeCookieName)?.value);
  return (
    <html lang="en" data-theme={theme === 'system' ? undefined : theme}>
      <body>
        <ThemeProvider initial={theme}>
          {/* The rail, then the page: each page brings its own <main> (design.md §7). */}
          <NavigationGuardProvider>
            <div className="flex min-h-dvh">
              <Rail />
              <div className="flex min-w-0 flex-1">{children}</div>
            </div>
          </NavigationGuardProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
