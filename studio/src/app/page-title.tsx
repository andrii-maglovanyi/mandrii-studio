import type { ReactNode } from 'react';
import { ThemeMenu } from './theme-menu.tsx';

/**
 * The page's one `h1`: bold, with more space under it. Focusable by script (after a delete).
 * Below 1024 px, where there is no rail, the Theme button ends its row
 * (add-studio-theme-toggle design.md §5).
 */
export function PageTitle({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3 lg:mb-7">
      <h1 className="text-[1.75rem]/tight font-bold tracking-tight lg:text-[1.875rem]" tabIndex={-1}>
        {children}
      </h1>
      {/* -my-2: the 44 px button reaches into the row's margins, so the row stays as tall as the heading and the page doesn't move. */}
      <div className="-my-2 lg:hidden">
        <ThemeMenu variant="icon" />
      </div>
    </div>
  );
}

/**
 * A page's <main>: the content column beside the rail and the status panel. A named
 * container, so the list can switch to compact rows by its own width (design.md §4).
 */
export function PageMain({ children }: Readonly<{ children: ReactNode }>) {
  return <main className="@container/main w-full max-w-304 min-w-0 px-4 pt-5 pb-10 lg:px-12 lg:pt-10">{children}</main>;
}
