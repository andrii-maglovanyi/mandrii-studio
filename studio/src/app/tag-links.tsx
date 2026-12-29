'use client';

import Link from 'next/link';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { TagView } from '../list/rows.ts';

const shown = 3;
const tagLink = 'text-muted-foreground decoration-border hover:text-foreground';

/**
 * Up to three tag links, then a "+N" button that opens the others in a popover, so a
 * row keeps one height and every tag can still filter the list (design.md §7).
 */
export function TagLinks({ tags }: Readonly<{ tags: TagView[] }>) {
  const rest = tags.slice(shown);
  return (
    <span className="flex min-w-0 items-center gap-3 overflow-hidden text-[0.8125rem] whitespace-nowrap">
      {tags.slice(0, shown).map((tag) => (
        <Link key={tag.href} className={tagLink} href={tag.href}>
          {tag.name}
        </Link>
      ))}
      {rest.length > 0 && (
        <Popover>
          <PopoverTrigger
            className="h-6 cursor-pointer rounded-md border border-border px-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
            aria-label={`${String(rest.length)} more tags`}
          >
            +{rest.length}
          </PopoverTrigger>
          <PopoverContent className="w-auto p-2" align="start">
            <ul className="grid gap-1" role="list">
              {rest.map((tag) => (
                <li key={tag.href}>
                  <Link className="block rounded-md px-2 py-1 text-sm text-foreground hover:bg-accent" href={tag.href}>
                    {tag.name}
                  </Link>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </span>
  );
}
