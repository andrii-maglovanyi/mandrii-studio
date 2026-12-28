import Link from 'next/link';
import { notFound } from 'next/navigation';
import { postsApi } from '../api/posts';
import { readCursor } from '../format/cursor';
import { formatDate } from '../format/date';

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: Readonly<HomePageProps>) {
  // Reading searchParams renders the page per request, so the build never calls the API.
  // Only `cursor` is read: other parameters (utm_source, fbclid) are ignored, never forwarded.
  const param = readCursor((await searchParams).cursor);
  if (param.kind === 'invalid') notFound();

  const page = await postsApi().listPublishedPosts(param.kind === 'cursor' ? param.cursor : undefined);
  if (page === null) notFound();

  return (
    <main>
      <h1>Posts</h1>
      {page.items.length === 0 ? (
        <p>No posts yet.</p>
      ) : (
        // Safari drops list semantics from a list with list-style: none, hence role="list".
        <ul className="list-none p-0" role="list">
          {page.items.map((post) => {
            const date = <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>;
            const tagNames = post.tags.map((tag) => tag.name).join(', ');
            return (
              <li key={post.slug}>
                <article>
                  <h2>
                    {/* A post without a title is named by its date, so the date isn't repeated below. */}
                    <Link href={`/posts/${encodeURIComponent(post.slug)}`}>{post.title ?? date}</Link>
                  </h2>
                  {post.title === null ? (
                    post.tags.length > 0 && <p className="text-sm text-neutral-600">{tagNames}</p>
                  ) : (
                    <p className="text-sm text-neutral-600">
                      {date}
                      {post.tags.length > 0 && <span> · {tagNames}</span>}
                    </p>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      )}
      {page.nextCursor !== null && (
        <nav aria-label="More posts">
          {/* The cursor is opaque: encode it so +, / or = survive the round trip. */}
          <Link href={`/?cursor=${encodeURIComponent(page.nextCursor)}`}>Older posts</Link>
        </nav>
      )}
    </main>
  );
}
