import { beforeEach, describe, expect, it, vi } from 'vitest';

// The editor's save action is a public endpoint (add-studio-post-editor design.md §4): input
// that isn't a save is refused before any API call. The API calls are replaced; refresh()
// needs a request, so it is replaced too.
const calls = vi.hoisted(() => ({ create: [] as unknown[], update: [] as unknown[], tags: [] as unknown[], refresh: 0 }));
const post = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Plans',
  slug: 'plans',
  status: 'draft',
  publishedAt: null,
  tags: [{ slug: 'go', name: 'Go' }],
  createdAt: '2026-12-20T09:00:00.000Z',
  updatedAt: '2026-12-28T14:05:00.000Z',
  body: 'Ideas for 2027',
};

vi.mock('next/cache', () => ({
  refresh: () => {
    calls.refresh++;
  },
}));
vi.mock('../api/posts.ts', () => ({
  studioApi: () => ({
    createPost: (...args: unknown[]) => {
      calls.create.push(args);
      return Promise.resolve({ ok: true, post });
    },
    updatePost: (...args: unknown[]) => {
      calls.update.push(args);
      return Promise.resolve({ ok: true, post });
    },
    setPostTags: (...args: unknown[]) => {
      calls.tags.push(args);
      return Promise.resolve({ ok: false, reason: 'failed' });
    },
  }),
}));

const { createDraft, savePost } = await import('./actions.ts');

beforeEach(() => {
  calls.create = [];
  calls.update = [];
  calls.tags = [];
  calls.refresh = 0;
});

describe('savePost', () => {
  it.each([
    ['a string', 'save'],
    ['an unknown change', { id: post.id, changes: { status: 'published' } }],
    ['a number title', { id: post.id, changes: { title: 42 } }],
    ['21 tags', { id: post.id, changes: {}, tags: Array.from({ length: 21 }, () => 'x') }],
  ])('refuses %s without asking the API', async (_name, input) => {
    await expect(savePost(input)).resolves.toEqual({ post: null, change: { ok: false, reason: 'failed' }, tags: 'unchanged' });
    expect(calls.update).toEqual([]);
    expect(calls.tags).toEqual([]);
    expect(calls.refresh).toBe(0);
  });

  it('sends the change, then the tags, and reports each part; refresh after a success', async () => {
    const result = await savePost({ id: post.id, changes: { body: 'x' }, tags: ['Go', 'Rust'] });

    expect(calls.update).toEqual([[post.id, { body: 'x' }]]);
    expect(calls.tags).toEqual([[post.id, ['Go', 'Rust']]]);
    expect(result).toEqual({ post, change: { ok: true }, tags: { ok: false, reason: 'failed' } });
    expect(calls.refresh).toBe(1);
  });

  it('sends no change request when only the tags changed, and no tags request when they did not', async () => {
    await savePost({ id: post.id, changes: {}, tags: ['Go'] });
    await savePost({ id: post.id, changes: { title: null } });

    expect(calls.update).toEqual([[post.id, { title: null }]]);
    expect(calls.tags).toEqual([[post.id, ['Go']]]);
  });
});

describe('createDraft', () => {
  it.each([
    ['a string', 'post'],
    ['an unknown key', { title: null, body: '', tags: [], status: 'published' }],
    ['a number body', { title: null, body: 42, tags: [] }],
  ])('refuses %s without asking the API', async (_name, input) => {
    await expect(createDraft(input)).resolves.toEqual({ post: null, change: { ok: false, reason: 'failed' }, tags: 'unchanged' });
    expect(calls.create).toEqual([]);
    expect(calls.refresh).toBe(0);
  });

  it('creates the post, then sets its tags, and refreshes', async () => {
    const result = await createDraft({ title: null, body: 'Cold.', tags: ['Go'] });

    expect(calls.create).toEqual([[{ title: null, body: 'Cold.' }]]);
    expect(calls.tags).toEqual([[post.id, ['Go']]]);
    expect(result).toEqual({ post, change: { ok: true }, tags: { ok: false, reason: 'failed' } });
    expect(calls.refresh).toBe(1);
  });

  it('sends no tags request without tags, and passes a slug the owner wrote', async () => {
    await createDraft({ title: 'Sea', body: '', slug: 'sea', tags: [] });

    expect(calls.create).toEqual([[{ title: 'Sea', body: '', slug: 'sea' }]]);
    expect(calls.tags).toEqual([]);
  });
});
