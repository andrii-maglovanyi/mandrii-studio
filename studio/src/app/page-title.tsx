import type { ReactNode } from 'react';

/** The page's one `h1`: bold, with more space under it. Focusable by script (after a delete). */
export function PageTitle({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <h1 className="mb-4 text-[1.75rem]/tight font-bold tracking-tight lg:mb-7 lg:text-[1.875rem]" tabIndex={-1}>
      {children}
    </h1>
  );
}

/** A page's <main>: the content column beside the rail and the status panel. */
export function PageMain({ children }: Readonly<{ children: ReactNode }>) {
  return <main className="w-full max-w-304 min-w-0 px-4 pt-5 pb-10 lg:px-12 lg:pt-10">{children}</main>;
}
