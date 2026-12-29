'use server';

import { refresh } from 'next/cache';
import { studioApi, type ActionResult } from '../api/posts.ts';

/**
 * The row actions (design.md §6). Each calls the API through the tested helpers, then,
 * when the post's state changed or it turned out to be gone, refresh(): the page's
 * Server Components (list and counts) run again in this same response, and the pages
 * kept for Back and Forward are dropped. Results never carry the API's text.
 */
async function run(action: Promise<ActionResult>): Promise<ActionResult> {
  const result = await action;
  if (result.ok || result.reason === 'gone') refresh();
  return result;
}

export async function publishPost(id: string): Promise<ActionResult> {
  return run(studioApi().publishPost(id));
}

export async function unpublishPost(id: string): Promise<ActionResult> {
  return run(studioApi().unpublishPost(id));
}

export async function deletePost(id: string): Promise<ActionResult> {
  return run(studioApi().deletePost(id));
}
