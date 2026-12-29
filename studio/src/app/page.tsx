import type { StudioPostPage } from '@mandrii/api-client';
import type { Metadata } from 'next';
import Link from 'next/link';
import { studioApi } from '../api/posts.ts';
import { listHref, readListQuery, type ListQuery, type SearchParams } from '../list/query.ts';
import { headerViews, rowView, sortChoiceViews } from '../list/rows.ts';
import { Message } from './message.tsx';
import { PageMain, PageTitle } from './page-title.tsx';
import { PostList } from './post-list.tsx';
import { SortSheet } from './sort-sheet.tsx';
import { StatusPanel, StatusTabs } from './status-nav.tsx';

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
        <PageTitle>Posts</PageTitle>
        <Message>
          This link isn&apos;t valid. <Link href="/">Show all posts</Link>
        </Message>
      </PageMain>
    );
  }

  const { query } = read;
  // Both from the API at once; either failing gets the error page.
  const api = studioApi();
  const [result, counts] = await Promise.all([api.listPosts(query), api.countPosts(query)]);
  // One time for every relative date on the page (design.md §8).
  const now = new Date();

  return (
    <>
      <StatusPanel query={query} counts={counts} />
      <PageMain>
      <PageTitle>Posts</PageTitle>
      <StatusTabs query={query} counts={counts} />
      <div className="mb-4 flex flex-wrap items-center gap-2.5 lg:mb-5">
        {query.tag !== undefined && (
          <p>
            Tag: <code className="rounded bg-muted px-1">{query.tag}</code>{' '}
            <Link className="max-sm:inline-flex max-sm:min-h-11 max-sm:items-center" href={listHref({ ...query, tag: undefined, cursor: undefined })}>Remove tag</Link>
          </p>
        )}
        <div className="ml-auto lg:hidden">
          <SortSheet choices={sortChoiceViews(query)} />
        </div>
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

/** "First page" and "Next page": at least 44 px tall. */
const pageLink = 'inline-flex min-h-11 items-center';

function Posts({ query, page, now }: Readonly<{ query: ListQuery; page: StudioPostPage; now: Date }>) {
  return (
    <>
      {page.items.length === 0 ? (
        <EmptyList query={query} />
      ) : (
        <PostList rows={page.items.map((post) => rowView(post, query, now))} headers={headerViews(query)} />
      )}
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

/** Which empty list this is: a later page, no match for the filters, or no posts at all. */
function EmptyList({ query }: Readonly<{ query: ListQuery }>) {
  if (query.cursor !== undefined) return <Message>No more posts.</Message>;
  if (query.status !== undefined || query.tag !== undefined) {
    return (
      <Message>
        No posts match these filters. <Link href="/">Clear filters</Link>
      </Message>
    );
  }
  return <Message>No posts yet.</Message>;
}
