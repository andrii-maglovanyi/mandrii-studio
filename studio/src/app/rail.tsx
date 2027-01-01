'use client';

import { GuardedLink } from './navigation-guard.tsx';
import { usePathname } from 'next/navigation';
import { sectionCurrent, sections } from './sections.ts';
import { AccountMenu } from './account-menu.tsx';

/**
 * The section rail at the left from 1024 px (design.md §7). A client component only to
 * read the address: the current section's tile is bright orange behind a white icon
 * (3.56:1, enough for an icon). The "M" mark isn't a link: its only destination would
 * duplicate Posts. Phones show no section navigation while Posts is the only section.
 * The Account menu sits at its foot.
 */
export function Rail() {
  const pathname = usePathname();
  // The sign-in pages have no rail (add-owner-login design.md §9).
  if (pathname === '/sign-in' || pathname.startsWith('/sign-in/')) return null;
  return (
    <div className="sticky top-0 hidden h-dvh w-19 shrink-0 flex-col items-center gap-1.5 border-r border-border bg-rail py-4.5 lg:flex">
      <div
        className="mb-3.5 grid size-9 place-items-center rounded-tile bg-ink font-extrabold text-ink-foreground"
        role="img"
        aria-label="Mandrii Studio"
      >
        M
      </div>
      <nav aria-label="Studio">
        <ul className="flex flex-col gap-1.5" role="list">
          {sections.map((section) => {
            const { href, label, icon: Icon } = section;
            const marked = sectionCurrent(section, pathname);
            const current = marked !== undefined;
            return (
              <li key={href}>
                <GuardedLink
                  className={`flex w-15 flex-col items-center gap-1 rounded-tile py-1.5 text-xs font-semibold no-underline ${current ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                  href={href}
                  aria-current={marked}
                >
                  <span
                    className={`grid h-9 w-10 place-items-center rounded-tile ${current ? 'bg-accent-fill text-accent-fill-foreground' : ''}`}
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                  {label}
                </GuardedLink>
              </li>
            );
          })}
        </ul>
      </nav>
      {/* At the foot, outside the section navigation (add-studio-theme-toggle design.md §5). */}
      <div className="mt-auto">
        <AccountMenu variant="rail" />
      </div>
    </div>
  );
}
