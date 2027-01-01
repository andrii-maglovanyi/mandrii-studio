'use server';

import { refresh } from 'next/cache';
import type { Post } from '@mandrii/api-client';
import { studioApi, type ActionResult, type EditorPublication, type SaveResult } from '../api/posts.ts';
import { parseCreateInput, parseSaveInput } from '../editor/action-input.ts';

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
  return run((await studioApi()).publishPost(id));
}

export async function unpublishPost(id: string): Promise<ActionResult> {
  return run((await studioApi()).unpublishPost(id));
}

/**
 * Publish and Unpublish from the editor (third code review): refresh() only after a change,
 * so a post deleted meanwhile keeps its editor open, with "This post no longer exists.",
 * rather than the refresh rendering its 404 page. An Unpublish that finds no post is gone.
 */
export async function publishFromEditor(id: string, handoff?: unknown): Promise<EditorPublication> {
  const result = await (await studioApi()).publishPostForEditor(id);
  // Not when the post couldn't be read: the route's render reads it again and may show the error page (code review).
  // Not for a post kept in place either: the editor opens its route itself (add-owner-login design.md §11).
  if (result.ok && result.post !== null && handoff !== true) refresh();
  return result;
}

/**
 * Unpublish answers 204, so the post is read again for its dates (improve-studio-editor-usability
 * design.md §8). A read that fails doesn't undo the unpublish: it is done, with no post. Only a
 * read that worked is followed by refresh(), whose render of the editor reads the post again
 * and would show the error page while the API can't answer (code review).
 */
export async function unpublishFromEditor(id: string, handoff?: unknown): Promise<EditorPublication> {
  const api = await studioApi();
  const result = await api.unpublishPost(id, 'gone');
  if (!result.ok) return result;
  const read = await api.getPost(id).catch(() => null);
  if (read?.kind !== 'post') return { ok: true, post: null };
  if (handoff !== true) refresh();
  return { ok: true, post: read.post };
}

export async function deletePost(id: string): Promise<ActionResult> {
  return run((await studioApi()).deletePost(id));
}

/** One part of a save: done, not sent because nothing changed, or why it failed. */
export type SavePart = { ok: true } | Exclude<SaveResult, { ok: true }>;

/** A save's outcome: the latest saved post, and how the change and the tags went. */
export interface SaveOutcome {
  post: Post | null;
  change: SavePart | 'unchanged';
  tags: SavePart | 'unchanged';
}

function part(result: SaveResult): SavePart {
  return result.ok ? { ok: true } : result;
}

function signedOut(part: SaveOutcome['tags']): boolean {
  return part !== 'unchanged' && !part.ok && part.reason === 'signed-out';
}

/**
 * Saves an existing post (add-studio-post-editor design.md §3): the changed fields with one
 * PATCH, then the tags with one PUT when they changed. Input that isn't a save is refused
 * before any request (design.md §4). After a success, refresh(): the list and counts are
 * read again, so Back never shows the list from before the save.
 */
export async function savePost(input: unknown): Promise<SaveOutcome> {
  const save = parseSaveInput(input);
  if (save === null) return { post: null, change: { ok: false, reason: 'failed' }, tags: 'unchanged' };
  const api = await studioApi();
  let post: Post | null = null;
  let change: SaveOutcome['change'] = 'unchanged';
  let tags: SaveOutcome['tags'] = 'unchanged';
  if (Object.keys(save.changes).length > 0) {
    const result = await api.updatePost(save.id, save.changes);
    change = part(result);
    if (result.ok) post = result.post;
    // Signed out: the action stops here (add-owner-login design.md §11).
    else if (result.reason === 'signed-out') return { post, change, tags };
  }
  if (save.tags !== undefined) {
    const result = await api.setPostTags(save.id, save.tags);
    tags = part(result);
    if (result.ok) post = result.post;
  }
  // No render after a signed-out step: its load would go to sign-in and throw the editor away.
  if (post !== null && !signedOut(tags) && save.handoff !== true) refresh();
  return { post, change, tags };
}

/**
 * Creates a new post on its first save (add-studio-post-editor design.md §2): the draft,
 * then its tags when it has any. The slug is sent only when the owner wrote one; otherwise
 * the API makes it. Input that isn't a create is refused before any request.
 */
export async function createDraft(input: unknown): Promise<SaveOutcome> {
  const draft = parseCreateInput(input);
  if (draft === null) return { post: null, change: { ok: false, reason: 'failed' }, tags: 'unchanged' };
  const api = await studioApi();
  const created = await api.createPost({ title: draft.title, body: draft.body, ...(draft.slug !== undefined && { slug: draft.slug }) });
  if (!created.ok) return { post: null, change: created, tags: 'unchanged' };
  let post = created.post;
  let tags: SaveOutcome['tags'] = 'unchanged';
  if (draft.tags.length > 0) {
    const result = await api.setPostTags(post.id, draft.tags);
    tags = part(result);
    if (result.ok) post = result.post;
  }
  // Signed out: the editor keeps the new post in place instead (add-owner-login design.md §11).
  if (!signedOut(tags)) refresh();
  return { post, change: { ok: true }, tags };
}
