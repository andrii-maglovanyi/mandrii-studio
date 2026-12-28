import type { StudioPostSummary } from '@mandrii/api-client';
import Link from 'next/link';
import { formatDateTime, postDate } from '../format/date.ts';
import type { Sort } from '../list/query.ts';
import styles from './posts.module.css';

const statusWords = { draft: 'Draft', published: 'Published' } as const;

/** One post in the list: title and status, then the sorted-by date and the tags. */
export function PostRow({ post, sort }: Readonly<{ post: StudioPostSummary; sort: Sort }>) {
  const date = postDate(post, sort);
  return (
    <li className={styles.post}>
      <div className={styles.line}>
        <Link className={styles.title} href={`/posts/${encodeURIComponent(post.id)}`}>
          {post.title}
        </Link>
        <span className={`${styles.status} ${styles[post.status]}`}>{statusWords[post.status]}</span>
      </div>
      <div className={styles.line}>
        <span className={styles.meta}>
          {'iso' in date ? (
            <>
              {date.label} <time dateTime={date.iso}>{formatDateTime(date.iso)}</time>
            </>
          ) : (
            date.label
          )}
        </span>
        {post.tags.length > 0 && (
          <ul className={styles.tags} aria-label="Tags">
            {post.tags.map((tag) => (
              <li key={tag.slug}>{tag.name}</li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
