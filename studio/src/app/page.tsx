import type { StudioPostPage } from '@mandrii/api-client';
import type { Metadata } from 'next';
import { X } from 'lucide-react';
import Link from 'next/link';
import { studioApi } from '../api/posts.ts';
import { listHref, readListQuery, type ListQuery, type SearchParams } from '../list/query.ts';
import { headerViews, rowView, sortChoiceViews } from '../list/rows.ts';
import { Message } from './message.tsx';
import { RememberListAddress } from './list-address.tsx';
import { NewPostButton } from './new-post-button.tsx';
import { PageMain, PageTitle } from './page-title.tsx';
import { PostList } from './post-list.tsx';
import { SearchField } from './search-field.tsx';
import { SortSheet } from './sort-sheet.tsx';
import { StatusPanel, StatusTabs } from './status-nav.tsx';
import { orSignIn } from './signed-out.ts';

// The layout's title template applies only to child segments, not to this page beside it.
export const metadata: Metadata = { title: 'Posts · Mandrii Studio' };

interface PostsPageProps {
  searchParams: Promise<SearchParams>;
}

/**
 * The post list. A bad link and a page link the API rejects get a message on this page
 * (status 200), not a 404: the page's own HTML shows it without JavaScript, and the owner
 * needs the way back more than a status code (design.md §7).
 */
export default async function PostsPage({ searchParams }: Readonly<PostsPageProps>) {
  // Reading searchParams renders the page per request, so the build never calls the API.
  const read = readListQuery(await searchParams);
  if (read.kind === 'invalid') {
    return (
      <PageMain>
        <PageTitle action={<NewPostButton />}>Posts</PageTitle>
        <Message>
          This link isn&apos;t valid. <Link href="/">Show all posts</Link>
        </Message>
      </PageMain>
    );
  }

  const { query } = read;
  // Both from the API at once; either failing gets the error page, an ended session sign-in.
  const api = await studioApi();
  const [result, counts] = await orSignIn(Promise.all([api.listPosts(query), api.countPosts(query)]));
  // One time for every relative date on the page (design.md §8).
  const now = new Date();

  return (
    <>
      <RememberListAddress />
      <StatusPanel query={query} counts={counts} />
      <PageMain>
      <PageTitle action={<NewPostButton />}>Posts</PageTitle>
      <StatusTabs query={query} counts={counts} />
      <div className="mb-4 flex flex-wrap items-center gap-2.5 lg:mb-5">
        {/* Wraps rather than overflowing at larger text: the sort button goes under the search (design.md §5).
            A row of its own on a phone, so the tag chip goes below; on a laptop it fills the row and
            gives way to the chip down to 20 rem, then the chip wraps (add-studio-date-column design.md §9). */}
        <div className="flex max-w-full min-w-0 basis-full flex-wrap gap-2 lg:min-w-[min(20rem,100%)] lg:flex-1 lg:basis-0">
          <SearchField query={query} />
          <SortSheet choices={sortChoiceViews(query)} />
        </div>
        {query.tag !== undefined && <TagChip query={query} tag={query.tag} />}
      </div>
      {result.kind === 'rejected-cursor' ? (
        <Message>
          This page link no longer works.{' '}
          <Link href={listHref({ ...query, cursor: undefined })}>First page</Link>
        </Message>
      ) : (
        <Posts query={query} page={result.page} now={now} />
      )}
      </PageMain>
    </>
  );
}

/** The public site's address for View on site, read when a request runs, trailing slashes dropped. Unset: no View on site. */
function siteUrl(): string | undefined {
  let url = process.env.SITE_URL ?? '';
  while (url.endsWith('/')) url = url.slice(0, -1);
  return url === '' ? undefined : url;
}

/** "First page" and "Next page": at least 44 px tall. */
const pageLink = 'inline-flex min-h-11 items-center';

function Posts({ query, page, now }: Readonly<{ query: ListQuery; page: StudioPostPage; now: Date }>) {
  return (
    <>
      {/* Always mounted, so an action that empties the list keeps its message and focus (design.md §6). */}
      <PostList
        rows={page.items.map((post) => rowView(post, query, now, siteUrl()))}
        headers={headerViews(query)}
        empty={<EmptyList query={query} />}
      />
      {(query.cursor !== undefined || page.nextCursor !== null) && (
        <nav className="mt-4 flex flex-wrap justify-between gap-4" aria-label="Pages">
          {query.cursor !== undefined && (
            <Link className={pageLink} href={listHref({ ...query, cursor: undefined })}>
              First page
            </Link>
          )}
          {/* The cursor is opaque: listHref encodes it so +, / or = survive the round trip. */}
          {page.nextCursor !== null && (
            <Link className={`${pageLink} ml-auto`} href={listHref({ ...query, cursor: page.nextCursor })}>
              Next page
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

/** The active tag filter, with a control that removes it and keeps the other choices. */
function TagChip({ query, tag }: Readonly<{ query: ListQuery; tag: string }>) {
  return (
    <span
      className="inline-flex h-9 max-w-full min-w-0 shrink-0 items-center gap-1 rounded-full bg-muted pl-3 text-meta lg:h-9.5 lg:max-w-[min(16rem,100%)] lg:rounded-lg lg:border lg:border-border lg:bg-transparent lg:pl-2.5 lg:text-control lg:pointer-coarse:h-11"
      role="group"
      aria-label="Tag filter"
    >
      {/* A long slug is cut with an ellipsis; its text and title keep all of it. */}
      <span className="shrink-0">Tag:</span>
      <b className="min-w-0 truncate" title={tag}>
        {tag}
      </b>
      {/* 44 by 44 px to tap, around a small cross; on a laptop too with a touch screen. */}
      <Link
        className="-my-1 grid size-11 place-items-center text-muted-foreground hover:text-foreground lg:size-8 lg:pointer-coarse:size-11"
        href={listHref({ ...query, tag: undefined, cursor: undefined })}
        aria-label="Remove tag"
      >
        <X className="size-3.5" aria-hidden />
      </Link>
    </span>
  );
}

/** Which empty list this is: a later page, no match for the filters, or no posts at all. */
function EmptyList({ query }: Readonly<{ query: ListQuery }>) {
  if (query.cursor !== undefined) return <Message>No more posts.</Message>;
  if (query.q !== undefined) {
    return (
      <Message>
        No posts match &quot;{query.q}&quot;. <Link href={listHref({ ...query, q: undefined, cursor: undefined })}>Clear search</Link>
      </Message>
    );
  }
  if (query.status !== undefined || query.tag !== undefined) {
    return (
      <Message>
        No posts match these filters. <Link href="/">Clear filters</Link>
      </Message>
    );
  }
  return <Message>No posts yet.</Message>;
}
