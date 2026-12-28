import type { Metadata } from 'next';
import { connection } from 'next/server';
import { studioApi } from '../api/posts.ts';
import { defaultOrder, defaultSort } from '../list/query.ts';
import { PostRow } from './post-row.tsx';
import styles from './posts.module.css';

// The layout's title template applies only to child segments, not to this page beside it.
export const metadata: Metadata = { title: 'Posts · Mandrii Studio' };

export default async function PostsPage() {
  // Render per request, never at build time: the build has no API.
  await connection();
  const query = { sort: defaultSort, order: defaultOrder };
  const result = await studioApi().listPosts(query);
  if (result.kind !== 'page') throw new Error('unreachable: no cursor was sent');

  return (
    <>
      <h1>Posts</h1>
      <ol className={styles.list}>
        {result.page.items.map((post) => (
          <PostRow key={post.id} post={post} sort={query.sort} />
        ))}
      </ol>
    </>
  );
}
