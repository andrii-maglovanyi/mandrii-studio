import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { postsApi } from '../../../api/posts';
import { formatDate } from '../../../format/date';
import { PostBody } from '../../../markdown/post-body';

interface PostPageProps {
  params: Promise<{ slug: string }>;
}

// The page and this call share one API request: postsApi() wraps the call in React's cache().
export async function generateMetadata({ params }: Readonly<PostPageProps>): Promise<Metadata> {
  const post = await postsApi().getPublishedPost((await params).slug);
  if (post === null) return {};
  // A post without a title is named by its publication day.
  const name = post.title ?? formatDate(post.publishedAt);
  return {
    title: name,
    openGraph: { title: name, type: 'article', publishedTime: post.publishedAt },
  };
}

export default async function PostPage({ params }: Readonly<PostPageProps>) {
  const { slug } = await params;
  const post = await postsApi().getPublishedPost(slug);
  if (post === null) notFound();

  const date = <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>;
  const tagNames = post.tags.map((tag) => tag.name).join(', ');
  return (
    <main>
      <article>
        {/* A post without a title is headed by its date, so the date isn't repeated below. */}
        <h1>{post.title ?? date}</h1>
        {post.title === null ? (
          post.tags.length > 0 && <p className="text-sm text-neutral-600">{tagNames}</p>
        ) : (
          <p className="text-sm text-neutral-600">
            {date}
            {post.tags.length > 0 && <span> · {tagNames}</span>}
          </p>
        )}
        <div className="leading-relaxed">
          <PostBody markdown={post.body} />
        </div>
      </article>
      <p>
        <Link href="/">All posts</Link>
      </p>
    </main>
  );
}
