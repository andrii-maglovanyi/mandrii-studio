import type { Metadata } from 'next';
import Link from 'next/link';
import { studioApi } from '../api/posts.ts';
import { listHref, readListQuery, type SearchParams } from '../list/query.ts';
import { ListForm } from './list-form.tsx';
import { PostRow } from './post-row.tsx';
import styles from './posts.module.css';

// The layout's title template applies only to child segments, not to this page beside it.
export const metadata: Metadata = { title: 'Posts · Mandrii Studio' };

interface PostsPageProps {
  searchParams: Promise<SearchParams>;
}

export default async function PostsPage({ searchParams }: Readonly<PostsPageProps>) {
  // Reading searchParams renders the page per request, so the build never calls the API.
  const read = readListQuery(await searchParams);
  if (read.kind === 'invalid') throw new Error('not handled yet: invalid list query');
  const { query } = read;

  const result = await studioApi().listPosts(query);
  if (result.kind !== 'page') throw new Error('not handled yet: rejected cursor');
  const { page } = result;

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
      <ol className={styles.list}>
        {page.items.map((post) => (
          <PostRow key={post.id} post={post} query={query} />
        ))}
      </ol>
      {(query.cursor !== undefined || page.nextCursor !== null) && (
        <nav className={styles.pages} aria-label="Pages">
          {query.cursor !== undefined && <Link href={listHref({ ...query, cursor: undefined })}>First page</Link>}
          {/* The cursor is opaque: listHref encodes it so +, / or = survive the round trip. */}
          {page.nextCursor !== null && <Link href={listHref({ ...query, cursor: page.nextCursor })}>Next page</Link>}
        </nav>
      )}
    </>
  );
}
