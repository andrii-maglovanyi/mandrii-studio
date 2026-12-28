import type { StudioPostSummary } from '@mandrii/api-client';
import Link from 'next/link';
import { formatDate, formatDateTime, postDate, untitledDate } from '../format/date.ts';
import { listHref, type ListQuery } from '../list/query.ts';

const statusWords = { draft: 'Draft', published: 'Published' } as const;
const statusColours = {
  draft: 'bg-draft text-draft-foreground',
  published: 'bg-published text-published-foreground',
} as const;

const line = 'flex flex-wrap items-baseline gap-x-3 gap-y-1';
/** Links at least 44 px tall on narrow screens. */
const touch = 'max-sm:inline-flex max-sm:min-h-11 max-sm:items-center';

/**
 * One post in the list: title and status, then the sorted-by date and the tags. Each tag
 * links to the list filtered by it, keeping the other choices, from the first page.
 */
export function PostRow({ post, query }: Readonly<{ post: StudioPostSummary; query: ListQuery }>) {
  const date = postDate(post, query.sort);
  return (
    <li className="grid gap-1 border-b border-border py-3">
      <div className={line}>
        {/* No prefetch: /posts/{id} is a 404 until the editor change builds it. */}
        {/* Long words (a pasted URL, a 60-letter word) wrap instead of widening the page. */}
        {/* A post without a title is named by its date: italic and muted, so it differs from a
            title by more than colour, announced as untitled, and followed by its slug. */}
        <Link
          className={`min-w-0 text-lg/[1.3] font-semibold wrap-anywhere ${touch}${post.title === null ? ' text-muted-foreground italic' : ''}`}
          href={`/posts/${encodeURIComponent(post.id)}`}
          prefetch={false}
        >
          {post.title ?? (
            <>
              <span className="sr-only">Untitled: </span>
              <time dateTime={untitledDate(post)}>{formatDate(untitledDate(post))}</time>
            </>
          )}
        </Link>
        {post.title === null && <span className="min-w-0 text-sm text-muted-foreground wrap-anywhere">{post.slug}</span>}
        <span className={`rounded-full px-2 text-sm font-semibold ${statusColours[post.status]}`}>
          {statusWords[post.status]}
        </span>
      </div>
      <div className={line}>
        <span className="text-sm text-muted-foreground">
          {'iso' in date ? (
            <>
              {date.label} <time dateTime={date.iso}>{formatDateTime(date.iso)}</time>
            </>
          ) : (
            date.label
          )}
        </span>
        {post.tags.length > 0 && (
          <ul className="flex flex-wrap gap-x-2 gap-y-1 text-sm max-sm:gap-x-3 max-sm:gap-y-0" role="list" aria-label="Tags">
            {post.tags.map((tag) => (
              <li key={tag.slug}>
                <Link className={touch} href={listHref({ ...query, tag: tag.slug, cursor: undefined })}>{tag.name}</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
