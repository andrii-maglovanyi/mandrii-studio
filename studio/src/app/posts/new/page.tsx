import type { Metadata } from 'next';
import { Editor } from '../../../editor/editor.tsx';

export const metadata: Metadata = { title: 'New post' };

/** The editor of a post that doesn't exist yet: nothing is stored until it is saved (design.md §2). */
export default function NewPostPage() {
  return <Editor post={null} />;
}
