import type { ReactNode } from 'react';

/** The page's one `h1`. */
export function PageTitle({ children }: Readonly<{ children: ReactNode }>) {
  return <h1 className="my-4 text-xl leading-tight font-bold">{children}</h1>;
}
