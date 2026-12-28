import type { ReactNode } from 'react';

/**
 * A boxed message in place of the list: a bad link, a stale page link, an empty list.
 * Its links are at least 44 px tall on narrow screens.
 */
export function Message({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <p className="my-4 rounded-md border border-border bg-muted px-4 py-3 max-sm:[&_a]:inline-flex max-sm:[&_a]:min-h-11 max-sm:[&_a]:items-center">
      {children}
    </p>
  );
}
