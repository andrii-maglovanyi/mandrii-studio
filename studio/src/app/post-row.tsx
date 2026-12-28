import type { StudioPostSummary } from '@mandrii/api-client';
import Link from 'next/link';
import { formatDateTime, postDate } from '../format/date.ts';
import { listHref, type ListQuery } from '../list/query.ts';
import styles from './posts.module.css';

const statusWords = { draft: 'Draft', published: 'Published' } as const;

/**
 * One post in the list: title and status, then the sorted-by date and the tags. Each tag
 * links to the list filtered by it, keeping the other choices, from the first page.
 */
export function PostRow({ post, query }: Readonly<{ post: StudioPostSummary; query: ListQuery }>) {
  const date = postDate(post, query.sort);
  return (
    <li className={styles.post}>
      <div className={styles.line}>
        {/* No prefetch: /posts/{id} is a 404 until the editor change builds it. */}
        <Link className={styles.title} href={`/posts/${encodeURIComponent(post.id)}`} prefetch={false}>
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
          <ul className={styles.tags} role="list" aria-label="Tags">
            {post.tags.map((tag) => (
              <li key={tag.slug}>
                <Link href={listHref({ ...query, tag: tag.slug, cursor: undefined })}>{tag.name}</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
