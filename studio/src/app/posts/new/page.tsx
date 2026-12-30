import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Editor } from '../../../editor/editor.tsx';

export const metadata: Metadata = { title: 'New post' };

/** The editor of a post that doesn't exist yet: nothing is stored until it is saved (design.md §2). */
export default async function NewPostPage() {
  // Rendered per request, so `now` is the visit's time, not the build's.
  await connection();
  return <Editor post={null} now={new Date().toISOString()} />;
}
