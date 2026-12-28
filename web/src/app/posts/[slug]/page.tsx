import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { postsApi } from '../../../api/posts';
import { formatDate } from '../../../format/date';
import { PostBody } from '../../../markdown/post-body';
import styles from '../../posts.module.css';

interface PostPageProps {
  params: Promise<{ slug: string }>;
}

// The page and this call ask for the same URL with the same options, so Next makes one API request.
export async function generateMetadata({ params }: Readonly<PostPageProps>): Promise<Metadata> {
  const post = await postsApi().getPublishedPost((await params).slug);
  if (post === null) return {};
  return {
    title: post.title,
    openGraph: { title: post.title, type: 'article', publishedTime: post.publishedAt },
  };
}

export default async function PostPage({ params }: Readonly<PostPageProps>) {
  const { slug } = await params;
  const post = await postsApi().getPublishedPost(slug);
  if (post === null) notFound();

  return (
    <main>
      <article>
        <h1>{post.title}</h1>
        <p className={styles.meta}>
          <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
          {post.tags.length > 0 && <span> · {post.tags.map((tag) => tag.name).join(', ')}</span>}
        </p>
        <div className={styles.body}>
          <PostBody markdown={post.body} />
        </div>
      </article>
      <p>
        <Link href="/">All posts</Link>
      </p>
    </main>
  );
}
