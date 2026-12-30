'use client';

import type { Post } from '@mandrii/api-client';
import { useState } from 'react';

interface EditorProps {
  /** The saved post, or null on /posts/new. */
  post: Post | null;
}

/** The post editor (add-studio-post-editor design.md §1): the typed values, against the saved post. */
export function Editor({ post }: Readonly<EditorProps>) {
  const [title, setTitle] = useState(post?.title ?? '');
  const [body, setBody] = useState(post?.body ?? '');
  const [slug, setSlug] = useState(post?.slug ?? '');
  const tags = post?.tags.map((tag) => tag.name) ?? [];

  return (
    <main className="w-full min-w-0 px-4 pt-5 pb-10 lg:px-12 lg:pt-10">
      <h1 className="text-xl font-bold">{post === null ? 'New post' : 'Edit post'}</h1>
      <input aria-label="Title" value={title} onChange={(event) => setTitle(event.target.value)} />
      <textarea aria-label="Body" value={body} onChange={(event) => setBody(event.target.value)} />
      <label>
        Slug
        <input value={slug} onChange={(event) => setSlug(event.target.value)} />
      </label>
      <ul aria-label="Tags">
        {tags.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </main>
  );
}
