import type { ReactNode } from 'react';
import { AccountMenu } from './account-menu.tsx';

/**
 * The page's one `h1`: bold, with more space under it. Focusable by script (after a delete).
 * `action` is the page's primary action, at the end of the row (the list's New post). Below
 * 1024 px, where there is no rail, the Account button ends the row (add-studio-theme-toggle
 * design.md §5).
 */
export function PageTitle({ children, action }: Readonly<{ children: ReactNode; action?: ReactNode }>) {
  return (
    // Wraps at larger text on a phone, where the heading and two 44 px controls no longer fit
    // one row: the controls then go under it, still at the end.
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 lg:mb-7">
      <h1 className="text-page-title/tight font-bold tracking-tight lg:text-3xl/tight" tabIndex={-1}>
        {children}
      </h1>
      {/* -my-2: the 44 px controls reach into the row's margins, so the row stays as tall as the heading and the page doesn't move. */}
      <div className="-my-2 ml-auto flex items-center gap-1 lg:my-0">
        {action}
        <div className="lg:hidden">
          <AccountMenu variant="icon" />
        </div>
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
