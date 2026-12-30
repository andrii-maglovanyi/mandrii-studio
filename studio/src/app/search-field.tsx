'use client';

import { Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { startTransition, useEffect, useRef, useState, type SubmitEvent } from 'react';
import { defaultOrder, defaultSort, listHref, type ListQuery } from '../list/query.ts';

/** How long typing must pause before the list follows. */
const pauseMs = 300;

/**
 * The toolbar's search (design.md §5). The field keeps its own text, because it has
 * two sources: typing, and the address changing under it (Back, Forward, a status
 * link, Clear search). It takes the address's `q` only on a change it didn't make, so
 * focus and caret survive every update; it is never re-keyed. A pending search is
 * cancelled by any navigation it didn't start, so a link followed during the pause
 * wins. `router.replace` keeps typing out of the history. Without JavaScript the
 * form sends a plain GET, with the other choices as hidden fields.
 */
export function SearchField({ query }: Readonly<{ query: ListQuery }>) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const address = searchParams.toString();
  const [text, setText] = useState(query.q ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The address this field navigated to and hasn't seen arrive yet, to tell its own changes from others. */
  const ownAddress = useRef<string | undefined>(undefined);
  /** The search last sent, or taken from the address: what a new search is compared with, never the render's (possibly stale) `q`. */
  const lastQ = useRef<string | undefined>(query.q);
  /** The choices of the latest render, for building the next address. */
  const currentQuery = useRef(query);

  useEffect(() => {
    currentQuery.current = query;
  }, [query]);

  useEffect(() => {
    if (address === ownAddress.current) {
      // Our own navigation arrived; anything after it is someone else's.
      ownAddress.current = undefined;
      return;
    }
    // Someone else changed the address (Back, a link): drop the pending search and follow it.
    clearTimeout(timer.current);
    ownAddress.current = undefined;
    // Trimmed, as the list reads it (readListQuery), so the field shows what was searched.
    const q = new URLSearchParams(address).get('q')?.trim() || undefined;
    lastQ.current = q;
    setText(q ?? '');
  }, [address]);

  useEffect(() => () => clearTimeout(timer.current), []);

  function send(value: string) {
    clearTimeout(timer.current);
    const q = value.trim() === '' ? undefined : value.trim();
    if (q === lastQ.current) return;
    lastQ.current = q;
    const href = listHref({ ...currentQuery.current, q, cursor: undefined });
    // Compared the way URLSearchParams writes it (a space as +).
    ownAddress.current = new URLSearchParams(href.startsWith('/?') ? href.slice(2) : '').toString();
    startTransition(() => {
      router.replace(href, { scroll: false });
    });
  }

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    send(text);
  }

  return (
    <form className="max-w-full grow basis-48 lg:grow-0 lg:basis-88" role="search" method="get" action="/" onSubmit={onSubmit}>
      {query.status !== undefined && <input type="hidden" name="status" value={query.status} />}
      {query.tag !== undefined && <input type="hidden" name="tag" value={query.tag} />}
      {query.sort !== defaultSort && <input type="hidden" name="sort" value={query.sort} />}
      {query.order !== defaultOrder && <input type="hidden" name="order" value={query.order} />}
      <label className="flex h-11 items-center gap-2 rounded-xl bg-muted px-3 text-muted-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring lg:h-9.5 lg:pointer-coarse:h-11 lg:rounded-tile lg:border lg:border-border lg:bg-transparent">
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="sr-only">Search posts</span>
        <input
          className="h-full w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground lg:text-control"
          type="search"
          name="q"
          placeholder="Search posts"
          maxLength={100}
          autoComplete="off"
          value={text}
          onChange={(event) => {
            const value = event.target.value;
            setText(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              send(value);
            }, pauseMs);
          }}
        />
      </label>
    </form>
  );
}
