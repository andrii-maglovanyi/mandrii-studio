'use client';

import { PostBody } from '@mandrii/post-markdown';
import { formatDate } from '../format/date.ts';

interface PostPreviewProps {
  title: string;
  body: string;
  tags: readonly string[];
  /** The post's publication, when it is published. */
  publishedAt: string | null;
}

/**
 * The post as the site's post page shows it (add-studio-post-editor design.md §6): its
 * heading, a line with the date (or Draft) and tags, then the body through the site's own
 * renderer, in the site's line height. An untitled post is headed by the date the site
 * would show: its publication, or today for a post not published yet. Loaded on first use.
 */
export default function PostPreview({ title, body, tags, publishedAt }: Readonly<PostPreviewProps>) {
  const date = formatDate(publishedAt ?? new Date().toISOString());
  const meta = [publishedAt === null ? 'Draft' : date, ...(tags.length > 0 ? [tags.join(', ')] : [])].join(' · ');
  return (
    <article className="post-preview">
      <h1>{title === '' ? date : title}</h1>
      <p className="text-sm text-muted-foreground">{meta}</p>
      <div className="leading-relaxed" data-post-preview>
        {body.trim() === '' ? <p className="text-muted-foreground">Nothing to preview yet.</p> : <PostBody markdown={body} />}
      </div>
    </article>
  );
}
