'use client';

import { PostBody } from '@mandrii/post-markdown';
import { formatDate } from '../format/date.ts';

interface PostPreviewProps {
  title: string;
  body: string;
  tags: readonly string[];
  /** The post's first publication, kept when it is unpublished; null if it never was. */
  publishedAt: string | null;
  published: boolean;
}

/**
 * The post as the site's post page shows it (add-studio-post-editor design.md §6): its
 * heading, a line with the date (or Draft) and tags, then the body through the site's own
 * renderer, in the site's line height. An untitled post is headed by the date the site
 * would show: its publication, which publishing again keeps, or today for a post never
 * published; its date isn't repeated in the line, as on the site
 * (improve-studio-editor-usability design.md §10). Loaded on first use.
 */
export default function PostPreview({ title, body, tags, publishedAt, published }: Readonly<PostPreviewProps>) {
  const date = formatDate(publishedAt ?? new Date().toISOString());
  // A draft says so; a published post shows its date, unless the heading already is the date.
  let state = ['Draft'];
  if (published) state = title === '' ? [] : [date];
  const meta = [...state, ...(tags.length > 0 ? [tags.join(', ')] : [])].join(' · ');
  return (
    <article className="post-preview">
      <h1>{title === '' ? date : title}</h1>
      {meta !== '' && <p className="text-sm text-muted-foreground">{meta}</p>}
      <div className="leading-relaxed" data-post-preview>
        {body.trim() === '' ? <p className="text-muted-foreground">Nothing to preview yet.</p> : <PostBody markdown={body} />}
      </div>
    </article>
  );
}
