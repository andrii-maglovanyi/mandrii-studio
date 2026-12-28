import type { StudioPostPage } from '@mandrii/api-client';
import type { Metadata } from 'next';
import Link from 'next/link';
import { studioApi } from '../api/posts.ts';
import { listHref, readListQuery, type ListQuery, type SearchParams } from '../list/query.ts';
import { ListForm } from './list-form.tsx';
import { PostRow } from './post-row.tsx';
import styles from './posts.module.css';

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
      <>
        <h1>Posts</h1>
        <p className={styles.message}>
          This link isn&apos;t valid. <Link href="/">Show all posts</Link>
        </p>
      </>
    );
  }

  const { query } = read;
  const result = await studioApi().listPosts(query);

  return (
    <>
      <h1>Posts</h1>
      <ListForm query={query} />
      {query.tag !== undefined && (
        <p className={styles.activeTag}>
          Tag: <code>{query.tag}</code>{' '}
          <Link href={listHref({ ...query, tag: undefined, cursor: undefined })}>Remove tag</Link>
        </p>
      )}
      {result.kind === 'rejected-cursor' ? (
        <p className={styles.message}>
          This page link no longer works.{' '}
          <Link href={listHref({ ...query, cursor: undefined })}>First page</Link>
        </p>
      ) : (
        <PostList query={query} page={result.page} />
      )}
    </>
  );
}

function PostList({ query, page }: Readonly<{ query: ListQuery; page: StudioPostPage }>) {
  return (
    <>
      {page.items.length === 0 ? (
        <EmptyList query={query} />
      ) : (
        <ol className={styles.list} role="list">
          {page.items.map((post) => (
            <PostRow key={post.id} post={post} query={query} />
          ))}
        </ol>
      )}
      {(query.cursor !== undefined || page.nextCursor !== null) && (
        <nav className={styles.pages} aria-label="Pages">
          {query.cursor !== undefined && <Link href={listHref({ ...query, cursor: undefined })}>First page</Link>}
          {/* The cursor is opaque: listHref encodes it so +, / or = survive the round trip. */}
          {page.nextCursor !== null && (
            <Link className={styles.next} href={listHref({ ...query, cursor: page.nextCursor })}>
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
  if (query.cursor !== undefined) return <p className={styles.message}>No more posts.</p>;
  if (query.status !== undefined || query.tag !== undefined) {
    return (
      <p className={styles.message}>
        No posts match these filters. <Link href="/">Clear filters</Link>
      </p>
    );
  }
  return <p className={styles.message}>No posts yet.</p>;
}
