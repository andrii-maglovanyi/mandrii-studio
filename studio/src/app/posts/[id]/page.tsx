import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { studioApi } from '../../../api/posts.ts';
import { orSignIn } from '../../signed-out.ts';
import { Editor } from '../../../editor/editor.tsx';
import { formatDate, untitledDate } from '../../../format/date.ts';

interface EditPostPageProps {
  params: Promise<{ id: string }>;
}

// The metadata and the page share one API request per render. Both go to sign-in when the
// session has ended: the metadata runs first, so it must redirect too (add-owner-login design.md §7).
const loadPost = cache(async (id: string) => orSignIn((await studioApi()).getPost(id)));

export async function generateMetadata({ params }: Readonly<EditPostPageProps>): Promise<Metadata> {
  const result = await loadPost((await params).id);
  if (result.kind === 'not-found') return {};
  const { post } = result;
  return { title: post.title ?? `Post from ${formatDate(untitledDate(post))}` };
}

/**
 * The editor of one post (add-studio-post-editor design.md §1), read from the API on
 * every visit. A malformed id is not found without asking the API; any other failure
 * throws, so the error page shows with status 500.
 */
export default async function EditPostPage({ params }: Readonly<EditPostPageProps>) {
  const result = await loadPost((await params).id);
  if (result.kind === 'not-found') notFound();
  return <Editor post={result.post} now={new Date().toISOString()} />;
}
