import { beforeEach, describe, expect, it, vi } from 'vitest';

// The editor's save action is a public endpoint (add-studio-post-editor design.md §4): input
// that isn't a save is refused before any API call. The API calls are replaced; refresh()
// needs a request, so it is replaced too.
interface Calls {
  create: unknown[];
  update: unknown[];
  tags: unknown[];
  refresh: number;
  reads: number;
  unpublish: { ok: boolean };
  read: 'post' | 'not-found' | 'throws';
  published: 'post' | 'unreadable';
}
const calls = vi.hoisted((): Calls => ({ create: [], update: [], tags: [], refresh: 0, reads: 0, unpublish: { ok: true }, read: 'post', published: 'post' }));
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
    publishPost: () => Promise.resolve({ ok: true }),
    publishPostForEditor: () =>
      Promise.resolve({ ok: true, post: calls.published === 'post' ? { ...post, status: 'published', publishedAt: '2026-12-31T09:00:00.000Z' } : null }),
    unpublishPost: () => Promise.resolve(calls.unpublish),
    getPost: () => {
      calls.reads++;
      if (calls.read === 'throws') return Promise.reject(new Error('GET /studio/posts/{id} failed: 500'));
      return Promise.resolve(calls.read === 'post' ? { kind: 'post', post: { ...post, updatedAt: '2026-12-31T09:00:00.000Z' } } : { kind: 'not-found' });
    },
  }),
}));

const { createDraft, publishFromEditor, savePost, unpublishFromEditor } = await import('./actions.ts');

beforeEach(() => {
  calls.create = [];
  calls.update = [];
  calls.tags = [];
  calls.refresh = 0;
  calls.reads = 0;
  calls.unpublish = { ok: true };
  calls.read = 'post';
  calls.published = 'post';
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

// The editor's publication actions return the API's post, so the editor shows its dates
// (improve-studio-editor-usability design.md §8).
describe('publishFromEditor', () => {
  it('returns the post the API published, and refreshes', async () => {
    await expect(publishFromEditor(post.id)).resolves.toEqual({ ok: true, post: { ...post, status: 'published', publishedAt: '2026-12-31T09:00:00.000Z' } });
    expect(calls.refresh).toBe(1);
  });

  // Code review: the route's render would read the post again and could show the error page.
  it('doesn’t refresh when the published post couldn’t be read', async () => {
    calls.published = 'unreadable';

    await expect(publishFromEditor(post.id)).resolves.toEqual({ ok: true, post: null });
    expect(calls.refresh).toBe(0);
  });
});

describe('unpublishFromEditor', () => {
  it('returns the post read after unpublishing', async () => {
    await expect(unpublishFromEditor(post.id)).resolves.toEqual({ ok: true, post: { ...post, updatedAt: '2026-12-31T09:00:00.000Z' } });
    expect(calls.reads).toBe(1);
  });

  it.each(['throws', 'not-found'] as const)('still counts as done when the read after it %s, with no post', async (read) => {
    calls.read = read;

    await expect(unpublishFromEditor(post.id)).resolves.toEqual({ ok: true, post: null });
  });

  it('reads nothing when the unpublish fails', async () => {
    calls.unpublish = { ok: false };

    await expect(unpublishFromEditor(post.id)).resolves.toEqual({ ok: false });
    expect(calls.reads).toBe(0);
  });
});
