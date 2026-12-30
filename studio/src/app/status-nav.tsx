import type { StudioPostCounts } from '@mandrii/api-client';
import { Globe, List, PenLine, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { listHref, type ListQuery, type Status } from '../list/query.ts';

interface Choice {
  label: string;
  status: Status | undefined;
  icon: LucideIcon;
  count: (counts: StudioPostCounts) => number;
}

const choices: readonly Choice[] = [
  { label: 'All', status: undefined, icon: List, count: (counts) => counts.draft + counts.published },
  { label: 'Drafts', status: 'draft', icon: PenLine, count: (counts) => counts.draft },
  { label: 'Published', status: 'published', icon: Globe, count: (counts) => counts.published },
];

interface StatusNavProps {
  query: ListQuery;
  counts: StudioPostCounts;
}

/** Each status's link: the same tag, search and sort, from the first page. */
function hrefFor(query: ListQuery, status: Status | undefined) {
  return listHref({ ...query, status, cursor: undefined });
}

/**
 * The statuses as a panel beside the list from 1280 px (design.md §7). The counts
 * follow the search and tag, so each says what its link shows.
 */
export function StatusPanel({ query, counts }: Readonly<StatusNavProps>) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-border px-4 py-6 xl:block">
      <p className="mx-2.5 mb-2.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Status</p>
      <nav aria-label="Status">
        <ul className="grid gap-0.5" role="list">
          {choices.map(({ label, status, icon: Icon, count }) => {
            const current = query.status === status;
            return (
              <li key={label}>
                <Link
                  className={`flex items-center gap-2.5 rounded-tile px-2.5 py-2 text-foreground pointer-coarse:min-h-11 no-underline hover:bg-muted ${current ? 'bg-muted font-semibold' : 'font-medium'}`}
                  href={hrefFor(query, status)}
                  aria-current={current ? 'page' : undefined}
                >
                  <Icon className={`size-4 ${current ? '' : 'text-muted-foreground'}`} aria-hidden />
                  {label}
                  <span
                    className={`ml-auto min-w-6 rounded-md px-1.5 text-center text-xs/5 font-semibold ${current ? 'bg-ink text-ink-foreground' : 'bg-border text-foreground'}`}
                  >
                    {count(counts)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}

/**
 * The statuses as tabs above the toolbar, below 1280 px: the current one in the
 * foreground colour with a bright orange underline. 44 px tall on phones.
 */
export function StatusTabs({ query, counts }: Readonly<StatusNavProps>) {
  return (
    <nav className="mb-4 border-b border-border xl:hidden" aria-label="Status">
      {/* Scrolls sideways in its own row when larger text makes the tabs too wide
          (design.md §5). The list, not each link, sits over the nav's hairline, because a
          scrolling box clips what hangs out of it; for the same reason the focus outline
          is drawn inside each tab, with 4 px of padding so it doesn't cross the text. */}
      <ul className="-mb-px flex gap-5 overflow-x-auto overflow-y-hidden [scrollbar-width:none]" role="list">
        {choices.map(({ label, status, count }) => {
          const current = query.status === status;
          return (
            <li key={label} className="shrink-0">
              <Link
                className={`inline-flex min-h-11 whitespace-nowrap min-w-11 px-1 focus-visible:-outline-offset-2 items-center justify-center gap-1.5 border-b-2 no-underline ${current ? 'border-accent-fill font-semibold text-foreground' : 'border-transparent font-medium text-muted-foreground hover:text-foreground'}`}
                href={hrefFor(query, status)}
                aria-current={current ? 'page' : undefined}
              >
                {label}
                <span className="text-sm">{count(counts)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
