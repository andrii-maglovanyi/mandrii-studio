import type { Post } from '@mandrii/api-client';
import { useId } from 'react';
import { StatusBadge } from '../app/post-list.tsx';
import { formatDateTime, formatRelative } from '../format/date.ts';
import { FieldProblem, problemProps } from './field-problem.tsx';
import { TagsField } from './tags-field.tsx';

export interface DetailsProps {
  /** The saved post, or null for a post not saved yet. */
  post: Post | null;
  /** The time relative dates are counted from. */
  now: Date;
  slug: string;
  onSlugChange: (slug: string) => void;
  /** Focus left the slug field: its format is checked (improve-studio-editor-usability design.md §6). */
  onSlugBlur: () => void;
  /** Why the slug can't be saved, shown under it. */
  slugProblem?: string;
  /** A published post's slug can't change. */
  slugReadOnly?: boolean;
  /** What happens to the slug: it follows the title, or the API sets it. */
  slugHint?: string;
  tags: readonly string[];
  onTagsChange: (tags: string[]) => void;
  tagsProblem?: string;
  onTagsProblem: (problem: string | undefined) => void;
  /** The name typed in the tag field and not yet added. */
  tagDraft: string;
  onTagDraftChange: (draft: string) => void;
  /** While a new post is created: nothing can be added or removed. */
  tagsReadOnly?: boolean;
  /** Larger targets, in the phone's sheet. */
  touch?: boolean;
}

const sectionLabel = 'mb-2 text-meta font-medium text-muted-foreground';
const field =
  'h-9.5 w-full min-w-0 rounded-tile border border-border bg-transparent px-3 text-sm read-only:bg-muted read-only:text-muted-foreground';

/**
 * The post's details (add-studio-post-editor design.md §11): status and dates, slug and
 * tags. The laptop's details column and the phone's Details sheet both show it.
 */
export function PostDetails({ post, now, slug, onSlugChange, onSlugBlur, slugProblem, slugHint, slugReadOnly = false, tags, onTagsChange, tagsProblem, onTagsProblem, tagDraft, onTagDraftChange, tagsReadOnly = false, touch = false }: Readonly<DetailsProps>) {
  const slugId = useId();
  const status = post?.status ?? 'draft';
  return (
    <div className="flex flex-col gap-6">
      <section>
        <h2 className={sectionLabel}>Status</h2>
        <StatusBadge status={status} />
        <div className="mt-2 grid gap-0.5 text-meta text-muted-foreground">
          {post === null ? (
            <p>Not saved yet</p>
          ) : (
            <>
              {post.status === 'published' && post.publishedAt !== null && <p>Published {formatDateTime(post.publishedAt)}</p>}
              <p>
                Updated <time dateTime={post.updatedAt} title={formatDateTime(post.updatedAt)}>{formatRelative(post.updatedAt, now)}</time>
              </p>
              <p>Created {formatDateTime(post.createdAt)}</p>
            </>
          )}
        </div>
      </section>
      <section>
        <h2 className={sectionLabel}>
          <label htmlFor={slugId}>Slug</label>
        </h2>
        <input
          id={slugId}
          data-field="slug"
          className={field}
          value={slug}
          onChange={(event) => onSlugChange(event.target.value)}
          onBlur={onSlugBlur}
          readOnly={slugReadOnly}
          spellCheck={false}
          autoCapitalize="none"
          {...problemProps(slugProblem, `${slugId}-problem`, slugHint === undefined ? undefined : `${slugId}-hint`)}
        />
        <FieldProblem problem={slugProblem} id={`${slugId}-problem`} />
        {slugHint !== undefined && (
          <p id={`${slugId}-hint`} className="mt-1.5 text-meta text-pretty text-muted-foreground">
            {slugHint}
          </p>
        )}
      </section>
      <section>
        <h2 className={sectionLabel}>Tags</h2>
        <TagsField tags={tags} onChange={onTagsChange} problem={tagsProblem} onProblem={onTagsProblem} draft={tagDraft} onDraftChange={onTagDraftChange} touch={touch} readOnly={tagsReadOnly} />
      </section>
    </div>
  );
}
