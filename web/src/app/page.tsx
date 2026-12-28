import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { postsApi } from '../api/posts';
import { formatDate } from '../format/date';
import styles from './posts.module.css';

export default async function HomePage() {
  // Render per request: the API address is read at run time, and the build never calls the API.
  await connection();
  const page = await postsApi().listPublishedPosts();
  if (page === null) notFound();

  return (
    <main>
      <h1>Posts</h1>
      {page.items.length === 0 ? (
        <p>No posts yet.</p>
      ) : (
        <ul className={styles.list}>
          {page.items.map((post) => (
            <li key={post.slug}>
              <article>
                <h2>
                  <Link href={`/posts/${encodeURIComponent(post.slug)}`}>{post.title}</Link>
                </h2>
                <p className={styles.meta}>
                  <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
                  {post.tags.length > 0 && <span> · {post.tags.map((tag) => tag.name).join(', ')}</span>}
                </p>
              </article>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
