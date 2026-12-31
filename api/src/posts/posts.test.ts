import { randomUUID } from 'node:crypto';
import net from 'node:net';
import type { LightMyRequestResponse } from 'fastify';
import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { createDatabase } from '../db/database.js';
import { captureLogs } from '../testing/capture-logs.js';
import { waitFor } from '../testing/wait-for.js';
import { backendPid, waitUntilBlocked } from '../testing/wait-until-blocked.js';
import { loggedTestDatabase, resetDatabase, separateTestDatabase, testDatabase, testStore } from '../testing/database.js';
import { createPostgresPostStore } from './postgres-store.js';
import type { Post, PostStore } from './store.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  const store = createPostgresPostStore(testDatabase());
  const app = buildApp({ auth: testAuth(),  store });
  return { app, store };
}

/**
 * Inserts `count` posts whose updated_at rises one minute per post, and returns
 * their ids in that order (oldest update first).
 */
async function insertPostsUpdatedInOrder(count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const row = await testDatabase()
      .insertInto('posts')
      .values({ slug: `post-${String(i)}`, title: `Post ${String(i)}`, updated_at: new Date(Date.UTC(2026, 0, 1, 0, i)) })
      .returning('id')
      .executeTakeFirstOrThrow();
    ids.push(row.id);
  }
  return ids;
}

/** The ids of the stored posts, read through the store's list. */
async function storedIds(store: PostStore): Promise<string[]> {
  return (await store.listStudioPosts({ limit: 100, sort: 'updatedAt', order: 'desc' })).items.map((post) => post.id);
}

const isoTimestamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

const validPost = { title: 'Hello world', slug: 'hello-world', body: 'First post.' };

interface ProblemBody {
  type: string;
  title: string;
  status: number;
  detail: string;
  errors?: { field: string; message: string }[];
}

function messageFor(res: LightMyRequestResponse, field: string): string | undefined {
  return res.json<ProblemBody>().errors?.find((e) => e.field === field)?.message;
}

/** Asserts a 400 problem+json whose `errors` name exactly `fields`, one entry each. */
function expectValidationProblem(res: LightMyRequestResponse, fields: string[]) {
  expect(res.statusCode).toBe(400);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  const problem = res.json<ProblemBody>();
  expect(problem).toMatchObject({ type: 'about:blank', title: 'Bad Request', status: 400 });
  expect(problem.detail).toEqual(expect.any(String));
  expect(problem.errors?.map((e) => e.field).toSorted((a, b) => a.localeCompare(b))).toEqual(
    fields.toSorted((a, b) => a.localeCompare(b)),
  );
  for (const error of problem.errors ?? []) {
    expect(error.message).toEqual(expect.any(String));
    expect(error.message.length).toBeGreaterThan(0);
  }
}

describe('owner routes live under /studio', () => {
  const ownerRoutes = [
    ['GET', '/posts'],
    ['POST', '/posts'],
    ['GET', '/posts/:id'],
    ['PATCH', '/posts/:id'],
    ['DELETE', '/posts/:id'],
    ['PUT', '/posts/:id/publication'],
    ['DELETE', '/posts/:id/publication'],
    ['PUT', '/posts/:id/tags'],
  ] as const;

  it.each(ownerRoutes)('%s /studio%s exists', async (method, url) => {
    const { app } = setup();
    await app.ready();

    expect(app.hasRoute({ method, url: `/studio${url}` })).toBe(true);
  });

  // GET /posts and GET /posts/:param are public routes, so only the writes are checked here.
  it.each(ownerRoutes.filter(([method]) => method !== 'GET'))('%s %s no longer exists', async (method, url) => {
    const { app } = setup();
    await app.ready();

    expect(app.hasRoute({ method, url })).toBe(false);
  });
});

describe('POST /studio/posts', () => {
  it('valid post returns 201 draft with Location /studio/posts/{id}', async () => {
    const { app } = setup();
    // The database clock sets the times (whole milliseconds once in JSON).
    const before = Date.now() - 1;

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: validPost });

    expect(res.statusCode).toBe(201);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const post = res.json<Record<string, unknown>>();
    expect(Object.keys(post).toSorted((a, b) => a.localeCompare(b))).toEqual(
      ['body', 'createdAt', 'id', 'publishedAt', 'slug', 'status', 'tags', 'title', 'updatedAt'],
    );
    expect(post).toMatchObject({ ...validPost, status: 'draft', publishedAt: null, tags: [] });
    expect(post.createdAt).toMatch(isoTimestamp);
    expect(post.updatedAt).toBe(post.createdAt);
    const created = Date.parse(String(post.createdAt));
    expect(created).toBeGreaterThanOrEqual(before);
    expect(created).toBeLessThanOrEqual(Date.now());
    expect(post.id).toEqual(expect.any(String));
    expect(res.headers.location).toBe(`/studio/posts/${String(post.id)}`);
  });

  it('makes the slug from the title when none is sent', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { title: 'Hello world', body: '' } });

    expect(res.statusCode).toBe(201);
    expect(res.json<Post>().slug).toBe('hello-world');
  });

  it('accepts an empty body', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...validPost, body: '' } });

    expect(res.statusCode).toBe(201);
  });

  describe('rejects invalid input with 400 and stores nothing', () => {
    async function postAndExpectNothingStored(payload: unknown, fields: string[]) {
      const { app, store } = setup();
      const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: payload as object });
      expectValidationProblem(res, fields);
      expect(await storedIds(store)).toEqual([]);
    }

    it('lists the missing body for an empty object, and not the optional title or slug', async () => {
      await postAndExpectNothingStored({}, ['body']);
    });

    it('rejects a slug of null: left out is allowed, null is not', async () => {
      await postAndExpectNothingStored({ ...validPost, slug: null }, ['slug']);
    });

    it.each(['Hello World', '-hello', 'hello-', 'hello--world', 'héllo', '', 'a'.repeat(101)])(
      'rejects slug %j',
      async (slug) => {
        await postAndExpectNothingStored({ ...validPost, slug }, ['slug']);
      },
    );

    it('accepts a 100-character slug', async () => {
      const { app } = setup();
      const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...validPost, slug: 'a'.repeat(100) } });
      expect(res.statusCode).toBe(201);
    });

    it.each(['', '   ', '\t\n', 'a'.repeat(201)])('rejects title %j', async (title) => {
      await postAndExpectNothingStored({ ...validPost, title }, ['title']);
    });

    it('rejects a body over 100 000 characters', async () => {
      await postAndExpectNothingStored({ ...validPost, body: 'a'.repeat(100_001) }, ['body']);
    });

    it.each(['status', 'id', 'createdAt'])('rejects the unknown or read-only field %s', async (field) => {
      await postAndExpectNothingStored({ ...validPost, [field]: 'x' }, [field]);
    });

    it('does not coerce a number title to a string', async () => {
      await postAndExpectNothingStored({ ...validPost, title: 123 }, ['title']);
    });

    it('rejects a JSON body that is not an object', async () => {
      await postAndExpectNothingStored(['not', 'an', 'object'], ['']);
    });
  });

  it.each([
    ['slug', { ...validPost, slug: 'Bad Slug' }],
    ['title', { ...validPost, title: '   ' }],
  ])('explains the %s rule in words, not as a regex', async (field, payload) => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload });

    const error = res.json<ProblemBody>().errors?.find((e) => e.field === field);
    expect(error?.message).toBeDefined();
    expect(error?.message).not.toMatch(/pattern|\\S|\^\[/);
  });

  it('duplicate slug returns 409 and creates nothing', async () => {
    const { app, store } = setup();
    const first = await app.inject({ method: 'POST', url: '/studio/posts', payload: validPost });
    expect(first.statusCode).toBe(201);

    const res = await app.inject({
      method: 'POST',
      url: '/studio/posts',
      payload: { title: 'Another', slug: validPost.slug, body: 'Different body.' },
    });

    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Conflict', status: 409 });
    expect(res.json<ProblemBody>().detail).toContain('hello-world');
    expect(await storedIds(store)).toEqual([first.json<{ id: string }>().id]);
  });

  it('rejects a JSON content type with an empty body with 400 problem+json', async () => {
    const { app, store } = setup();

    const res = await app.inject({
      method: 'POST',
      url: '/studio/posts',
      headers: { 'content-type': 'application/json' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(await storedIds(store)).toEqual([]);
  });

  it('rejects malformed JSON with 400 problem+json', async () => {
    const { app, store } = setup();

    const res = await app.inject({
      method: 'POST',
      url: '/studio/posts',
      headers: { 'content-type': 'application/json' },
      payload: '{"title": ',
    });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Bad Request', status: 400 });
    expect(await storedIds(store)).toEqual([]);
  });
});

async function createPost(
  app: ReturnType<typeof setup>['app'],
  overrides: Partial<Record<keyof typeof validPost, string | null>> = {},
) {
  const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...validPost, ...overrides } });
  expect(res.statusCode).toBe(201);
  return res.json<Record<string, unknown>>();
}

describe('posts without a title', () => {
  const untitled = { slug: 'sea-walk', body: 'Went to the sea today.' };

  it('POST without a title creates a post whose title is null on every read', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: untitled });

    expect(res.statusCode).toBe(201);
    const post = res.json<Record<string, unknown>>();
    expect(post).toMatchObject({ ...untitled, title: null });
    expect((await app.inject({ method: 'GET', url: `/studio/posts/${String(post.id)}` })).json()).toMatchObject({ title: null });
    expect((await app.inject({ method: 'GET', url: '/studio/posts' })).json()).toMatchObject({ items: [{ id: post.id, title: null }] });
  });

  it('POST with title null creates an untitled post', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...untitled, title: null } });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ title: null });
  });

  it('PATCH with title null removes the title', async () => {
    const { app } = setup();
    const post = await createPost(app, { title: 'Hello' });
    const url = `/studio/posts/${String(post.id)}`;

    const res = await app.inject({ method: 'PATCH', url, payload: { title: null } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: null, slug: post.slug, body: post.body });
    expect((await app.inject({ method: 'GET', url })).json()).toMatchObject({ title: null });
  });

  it('PATCH with a title gives an untitled post one', async () => {
    const { app } = setup();
    const post = await createPost(app, { title: null });

    const res = await app.inject({ method: 'PATCH', url: `/studio/posts/${String(post.id)}`, payload: { title: 'Hello' } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: 'Hello' });
  });

  it('PATCH without a title leaves an untitled post untitled', async () => {
    const { app } = setup();
    const post = await createPost(app, { title: null });

    const res = await app.inject({ method: 'PATCH', url: `/studio/posts/${String(post.id)}`, payload: { body: 'New body.' } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: null, body: 'New body.' });
  });

  it.each(['', '   '])('still rejects the title %j with the visible-character message', async (title) => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...untitled, title } });

    expectValidationProblem(res, ['title']);
    expect(messageFor(res, 'title')).toMatch(/visible character/);
  });

  it('rejects a title of the wrong type with 400 naming it', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...untitled, title: 42 } });

    expectValidationProblem(res, ['title']);
  });
});

describe('GET /studio/posts', () => {
  it('returns empty items when there are no posts', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'GET', url: '/studio/posts' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual({ items: [], nextCursor: null });
  });

  it('lists each post as the post without its body, and no next page', async () => {
    const { app } = setup();
    const created = await createPost(app, { body: 'A long body the list leaves out.' });
    const { body, ...withoutBody } = (await app.inject({ method: 'GET', url: `/studio/posts/${String(created.id)}` })).json<
      Record<string, unknown>
    >();

    const res = await app.inject({ method: 'GET', url: '/studio/posts' });

    expect(body).toBe('A long body the list leaves out.');
    expect(res.json()).toEqual({ items: [withoutBody], nextCursor: null });
    expect(Object.keys(withoutBody).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'createdAt',
      'id',
      'publishedAt',
      'slug',
      'status',
      'tags',
      'title',
      'updatedAt',
    ]);
  });

  it('lists drafts by their last update, newest first, by default', async () => {
    const { app } = setup();
    const a = await createPost(app, { slug: 'post-a', title: 'A' });
    const b = await createPost(app, { slug: 'post-b', title: 'B' });
    const c = await createPost(app, { slug: 'post-c', title: 'C' });
    await app.inject({ method: 'PATCH', url: `/studio/posts/${String(a.id)}`, payload: { title: 'A changed' } });

    const res = await app.inject({ method: 'GET', url: '/studio/posts' });

    expect(res.statusCode).toBe(200);
    expect(res.json<{ items: { id: string }[] }>().items.map((item) => item.id)).toEqual([a.id, c.id, b.id]);
  });

  it('lists drafts and published posts', async () => {
    const { app } = setup();
    const draft = await createPost(app, { slug: 'draft' });
    const published = await createPost(app, { slug: 'published' });
    await app.inject({ method: 'PUT', url: `/studio/posts/${String(published.id)}/publication` });

    const res = await app.inject({ method: 'GET', url: '/studio/posts' });

    expect(res.json<{ items: { id: string; status: string }[] }>().items.map((item) => [item.id, item.status])).toEqual([
      [published.id, 'published'],
      [draft.id, 'draft'],
    ]);
  });

  it('gives the 20 last updated and a next cursor when 25 posts exist', async () => {
    const ids = await insertPostsUpdatedInOrder(25);

    const res = await setup().app.inject({ method: 'GET', url: '/studio/posts' });

    const page = res.json<{ items: { id: string }[]; nextCursor: string | null }>();
    expect(page.items.map((item) => item.id)).toEqual(ids.toReversed().slice(0, 20));
    expect(page.nextCursor).toEqual(expect.any(String));
  });
});

function expectNotFoundProblem(res: LightMyRequestResponse) {
  expect(res.statusCode).toBe(404);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Not Found', status: 404 });
}

interface StudioPage {
  items: { id: string }[];
  nextCursor: string | null;
}

/** Follows `nextCursor` from `url` to the last page; returns each page's ids. */
async function walkStudioList(url: string): Promise<string[][]> {
  const { app } = setup();
  const pages: string[][] = [];
  let next: string | null = url;
  while (next !== null) {
    const res: LightMyRequestResponse = await app.inject({ method: 'GET', url: next });
    expect(res.statusCode).toBe(200);
    const page: StudioPage = res.json<StudioPage>();
    pages.push(page.items.map((item) => item.id));
    const separator = url.includes('?') ? '&' : '?';
    next = page.nextCursor === null ? null : `${url}${separator}cursor=${page.nextCursor}`;
    expect(pages.length).toBeLessThan(200);
  }
  return pages;
}

/** Inserts a post with exactly this updated_at, written as SQL text so microseconds survive. */
async function insertPostUpdatedAt(slug: string, updatedAt: string): Promise<string> {
  const row = await testDatabase()
    .insertInto('posts')
    .values({ slug, title: slug, updated_at: sql<Date>`${updatedAt}::timestamptz` })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

describe('GET /studio/posts paging', () => {
  it('follows nextCursor to the other 5 of 25 posts', async () => {
    const ids = await insertPostsUpdatedInOrder(25);
    const { app } = setup();
    const first = (await app.inject({ method: 'GET', url: '/studio/posts' })).json<StudioPage>();

    const res = await app.inject({ method: 'GET', url: `/studio/posts?cursor=${String(first.nextCursor)}` });

    expect(res.statusCode).toBe(200);
    const second = res.json<StudioPage>();
    expect(second.items.map((item) => item.id)).toEqual(ids.toReversed().slice(20));
    expect(second.nextCursor).toBeNull();
  });

  it('gives 1 and 100 posts for the smallest and largest limit', async () => {
    await insertPostsUpdatedInOrder(101);
    const { app } = setup();

    for (const limit of [1, 100]) {
      const page = (await app.inject({ method: 'GET', url: `/studio/posts?limit=${String(limit)}` })).json<StudioPage>();
      expect(page.items).toHaveLength(limit);
      expect(page.nextCursor).toEqual(expect.any(String));
    }
  });

  it('ends a walk of 4 posts on a full second page with no cursor', async () => {
    const ids = await insertPostsUpdatedInOrder(4);

    const pages = await walkStudioList('/studio/posts?limit=2');

    expect(pages).toEqual([ids.toReversed().slice(0, 2), ids.toReversed().slice(2)]);
  });

  it('shows each of two posts with the same updated_at once', async () => {
    const a = await insertPostUpdatedAt('a', '2026-01-05T10:00:00.123456Z');
    const b = await insertPostUpdatedAt('b', '2026-01-05T10:00:00.123456Z');

    const pages = await walkStudioList('/studio/posts?sort=updatedAt&limit=1');

    const byId = (x: string, y: string) => x.localeCompare(y);
    expect(pages.flat().toSorted(byId)).toEqual([a, b].toSorted(byId));
    expect(pages.flat()).toHaveLength(2);
  });

  it('shows each of two posts updated within one millisecond once', async () => {
    const earlier = await insertPostUpdatedAt('earlier', '2026-01-05T10:00:00.123456Z');
    const later = await insertPostUpdatedAt('later', '2026-01-05T10:00:00.123457Z');

    const pages = await walkStudioList('/studio/posts?sort=updatedAt&limit=1');

    expect(pages.flat()).toEqual([later, earlier]);
  });

  it('continues after a post deleted between pages', async () => {
    const ids = await insertPostsUpdatedInOrder(3);
    const [c, b, a] = ids.toReversed();
    const { app } = setup();
    const first = (await app.inject({ method: 'GET', url: '/studio/posts?limit=2' })).json<StudioPage>();
    expect(first.items.map((item) => item.id)).toEqual([c, b]);
    await app.inject({ method: 'DELETE', url: `/studio/posts/${String(b)}` });

    const res = await app.inject({ method: 'GET', url: `/studio/posts?limit=2&cursor=${String(first.nextCursor)}` });

    expect(res.json<StudioPage>().items.map((item) => item.id)).toEqual([a]);
  });

  it.each(['0', '101', '010', 'abc'])('rejects limit=%s with 400 naming limit', async (limit) => {
    const res = await setup().app.inject({ method: 'GET', url: `/studio/posts?limit=${limit}` });

    expectValidationProblem(res, ['limit']);
    expect(messageFor(res, 'limit')).toBe('must be a whole number from 1 to 100');
  });

  it.each(['abc', ''])('rejects cursor=%j with 400 naming cursor', async (cursor) => {
    const res = await setup().app.inject({ method: 'GET', url: `/studio/posts?cursor=${cursor}` });

    expectValidationProblem(res, ['cursor']);
    expect(messageFor(res, 'cursor')).toBe('must be a cursor returned as nextCursor');
  });

  it('rejects an unknown parameter with 400 naming it', async () => {
    const res = await setup().app.inject({ method: 'GET', url: '/studio/posts?page=2' });

    expectValidationProblem(res, ['page']);
  });
});

describe('GET /studio/posts filters', () => {
  async function publish(app: ReturnType<typeof setup>['app'], id: unknown) {
    const res = await app.inject({ method: 'PUT', url: `/studio/posts/${String(id)}/publication` });
    expect(res.statusCode).toBe(200);
  }

  const idsOf = (res: LightMyRequestResponse) => res.json<StudioPage>().items.map((item) => item.id);

  it('status=draft lists only the drafts', async () => {
    const { app } = setup();
    const first = await createPost(app, { slug: 'first' });
    const second = await createPost(app, { slug: 'second' });
    const published = await createPost(app, { slug: 'published' });
    await publish(app, published.id);

    const res = await app.inject({ method: 'GET', url: '/studio/posts?status=draft' });

    expect(res.statusCode).toBe(200);
    expect(idsOf(res)).toEqual([second.id, first.id]);
  });

  it('counts a published-then-unpublished post as a draft', async () => {
    const { app } = setup();
    const post = await createPost(app);
    await publish(app, post.id);
    await app.inject({ method: 'DELETE', url: `/studio/posts/${String(post.id)}/publication` });

    const drafts = await app.inject({ method: 'GET', url: '/studio/posts?status=draft' });
    const published = await app.inject({ method: 'GET', url: '/studio/posts?status=published' });

    expect(idsOf(drafts)).toEqual([post.id]);
    expect(idsOf(published)).toEqual([]);
  });

  it('pages through the drafts only', async () => {
    const { app } = setup();
    const drafts = [];
    for (const slug of ['d1', 'p1', 'd2', 'p2', 'd3']) {
      const post = await createPost(app, { slug });
      if (slug.startsWith('p')) await publish(app, post.id);
      else drafts.push(post.id);
    }

    const pages = await walkStudioList('/studio/posts?status=draft&limit=2');

    expect(pages).toEqual([[drafts[2], drafts[1]], [drafts[0]]]);
  });

  it.each(['status=archived', 'status=draft&status=published'])('rejects %s with 400 naming status', async (query) => {
    const res = await setup().app.inject({ method: 'GET', url: `/studio/posts?${query}` });

    expectValidationProblem(res, ['status']);
    expect(messageFor(res, 'status')).toBe('must be one of: draft, published');
  });

  async function tag(app: ReturnType<typeof setup>['app'], id: unknown, names: string[]) {
    const res = await app.inject({ method: 'PUT', url: `/studio/posts/${String(id)}/tags`, payload: { tags: names } });
    expect(res.statusCode).toBe(200);
  }

  it('tag=go lists the posts with that tag, drafts included', async () => {
    const { app } = setup();
    const draft = await createPost(app, { slug: 'draft' });
    const published = await createPost(app, { slug: 'published' });
    const other = await createPost(app, { slug: 'other' });
    await tag(app, draft.id, ['Go']);
    await tag(app, published.id, ['Go', 'Rust']);
    await tag(app, other.id, ['Rust']);
    await publish(app, published.id);

    const res = await app.inject({ method: 'GET', url: '/studio/posts?tag=go' });

    expect(res.statusCode).toBe(200);
    expect(idsOf(res)).toEqual([published.id, draft.id]);
  });

  it('status and tag together list the posts matching both', async () => {
    const { app } = setup();
    const draft = await createPost(app, { slug: 'draft' });
    const published = await createPost(app, { slug: 'published' });
    await tag(app, draft.id, ['Go']);
    await tag(app, published.id, ['Go']);
    await publish(app, published.id);

    const res = await app.inject({ method: 'GET', url: '/studio/posts?status=published&tag=go' });

    expect(idsOf(res)).toEqual([published.id]);
  });

  it('gives an empty list for a tag no post carries', async () => {
    const { app } = setup();
    await createPost(app);

    const res = await app.inject({ method: 'GET', url: '/studio/posts?tag=rust' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [], nextCursor: null });
  });

  it.each([
    ['a value that is not a slug', 'tag=Not%20A%20Slug'],
    ['a NUL', 'tag=%00'],
    ['a 101-character tag', `tag=${'a'.repeat(101)}`],
    ['two tags', 'tag=go&tag=rust'],
  ])('rejects %s with 400 naming tag', async (_case, query) => {
    const res = await setup().app.inject({ method: 'GET', url: `/studio/posts?${query}` });

    expectValidationProblem(res, ['tag']);
    expect(messageFor(res, 'tag')).toBe('must be lowercase letters a-z, digits and single hyphens, not starting or ending with a hyphen');
  });

  it("rejects a cursor from one tag's list on another tag", async () => {
    const { app } = setup();
    for (const slug of ['a', 'b']) {
      const post = await createPost(app, { slug });
      await tag(app, post.id, ['Go', 'Rust']);
    }
    const cursor = (await app.inject({ method: 'GET', url: '/studio/posts?tag=go&limit=1' })).json<StudioPage>().nextCursor;
    expect(cursor).toEqual(expect.any(String));

    expectValidationProblem(await app.inject({ method: 'GET', url: `/studio/posts?tag=rust&cursor=${String(cursor)}` }), ['cursor']);
  });

  it('rejects a cursor from the drafts list on another status', async () => {
    const { app } = setup();
    for (const slug of ['a', 'b']) await createPost(app, { slug });
    const cursor = (await app.inject({ method: 'GET', url: '/studio/posts?status=draft&limit=1' })).json<StudioPage>().nextCursor;
    expect(cursor).toEqual(expect.any(String));

    for (const url of [`/studio/posts?cursor=${String(cursor)}`, `/studio/posts?status=published&cursor=${String(cursor)}`]) {
      expectValidationProblem(await app.inject({ method: 'GET', url }), ['cursor']);
    }
  });
});

describe('GET /studio/posts sorting', () => {
  const idsOf = (res: LightMyRequestResponse) => res.json<StudioPage>().items.map((item) => item.id);

  /** Posts A, B, C created in that order, then A changed. */
  async function createThenChangeFirst() {
    const { app } = setup();
    const a = await createPost(app, { slug: 'a' });
    const b = await createPost(app, { slug: 'b' });
    const c = await createPost(app, { slug: 'c' });
    await app.inject({ method: 'PATCH', url: `/studio/posts/${String(a.id)}`, payload: { title: 'A changed' } });
    return { app, a: a.id, b: b.id, c: c.id };
  }

  it('sort=createdAt&order=asc lists oldest created first', async () => {
    const { app, a, b, c } = await createThenChangeFirst();

    const res = await app.inject({ method: 'GET', url: '/studio/posts?sort=createdAt&order=asc' });

    expect(res.statusCode).toBe(200);
    expect(idsOf(res)).toEqual([a, b, c]);
  });

  it('sort=createdAt lists newest created first', async () => {
    const { app, a, b, c } = await createThenChangeFirst();

    expect(idsOf(await app.inject({ method: 'GET', url: '/studio/posts?sort=createdAt' }))).toEqual([c, b, a]);
  });

  it('sort=updatedAt&order=asc lists least recently updated first', async () => {
    const { app, a, b, c } = await createThenChangeFirst();

    expect(idsOf(await app.inject({ method: 'GET', url: '/studio/posts?sort=updatedAt&order=asc' }))).toEqual([b, c, a]);
  });

  it('shows each of two posts created at the same time once, smaller id first', async () => {
    // One transaction gives both rows the same created_at. The larger id is
    // written first, so storage order alone would list it first: only the id
    // tie-breaker puts the smaller id first and lets the cursor find the other.
    const smaller = '01900000-0000-7000-8000-000000000001';
    const larger = '01900000-0000-7000-8000-000000000002';
    await testDatabase()
      .transaction()
      .execute(async (trx) => {
        await trx.insertInto('posts').values({ id: larger, slug: 'b', title: 'B' }).execute();
        await trx.insertInto('posts').values({ id: smaller, slug: 'a', title: 'A' }).execute();
      });

    const pages = await walkStudioList('/studio/posts?sort=createdAt&order=asc&limit=1');

    expect(pages).toEqual([[smaller], [larger]]);
  });

  /** Inserts a post with this status and published_at (null: never published). */
  async function insertPublished(slug: string, status: 'draft' | 'published', publishedAt: string | null): Promise<string> {
    const row = await testDatabase()
      .insertInto('posts')
      .values({ slug, title: slug, status, published_at: publishedAt === null ? null : new Date(publishedAt) })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  it('sort=publishedAt lists newest published first, never published last', async () => {
    const a = await insertPublished('a', 'published', '2026-01-01T00:00:00Z');
    const b = await insertPublished('b', 'published', '2026-01-05T00:00:00Z');
    const c = await insertPublished('c', 'draft', null);

    const res = await setup().app.inject({ method: 'GET', url: '/studio/posts?sort=publishedAt' });

    expect(res.statusCode).toBe(200);
    expect(idsOf(res)).toEqual([b, a, c]);
  });

  it('sort=publishedAt&order=asc lists oldest published first, never published still last', async () => {
    const a = await insertPublished('a', 'published', '2026-01-01T00:00:00Z');
    const b = await insertPublished('b', 'published', '2026-01-05T00:00:00Z');
    const c = await insertPublished('c', 'draft', null);

    const res = await setup().app.inject({ method: 'GET', url: '/studio/posts?sort=publishedAt&order=asc' });

    expect(idsOf(res)).toEqual([a, b, c]);
  });

  it('places an unpublished post by the date it was published', async () => {
    const never = await insertPublished('never', 'draft', null);
    const unpublished = await insertPublished('unpublished', 'draft', '2026-01-01T00:00:00Z');
    const published = await insertPublished('published', 'published', '2026-01-05T00:00:00Z');

    const res = await setup().app.inject({ method: 'GET', url: '/studio/posts?sort=publishedAt' });

    expect(idsOf(res)).toEqual([published, unpublished, never]);
  });

  it.each(['desc', 'asc'])('pages one at a time past the posts never published (%s)', async (order) => {
    const published = await insertPublished('published', 'published', '2026-01-05T00:00:00Z');
    const never = [];
    for (const slug of ['n1', 'n2', 'n3']) never.push(await insertPublished(slug, 'draft', null));

    const pages = await walkStudioList(`/studio/posts?sort=publishedAt&order=${order}&limit=1`);

    expect(pages).toHaveLength(4);
    expect(pages[0]).toEqual([published]);
    expect(pages.slice(1).flat().toSorted((x, y) => x.localeCompare(y))).toEqual(never.toSorted((x, y) => x.localeCompare(y)));
  });

  it.each([
    ['sort', 'status', 'must be one of: date, updatedAt, createdAt, publishedAt, title'],
    ['order', 'up', 'must be one of: desc, asc'],
  ])('rejects %s=%s with 400 naming it', async (name, value, message) => {
    const res = await setup().app.inject({ method: 'GET', url: `/studio/posts?${name}=${value}` });

    expectValidationProblem(res, [name]);
    expect(messageFor(res, name)).toBe(message);
  });

  it('rejects a cursor sent with another sort or order', async () => {
    const { app } = setup();
    for (const slug of ['a', 'b']) await createPost(app, { slug });
    const fromDrafts = (await app.inject({ method: 'GET', url: '/studio/posts?status=draft&limit=1' })).json<StudioPage>().nextCursor;
    const fromAsc = (await app.inject({ method: 'GET', url: '/studio/posts?order=asc&limit=1' })).json<StudioPage>().nextCursor;

    for (const url of [`/studio/posts?status=draft&sort=createdAt&cursor=${String(fromDrafts)}`, `/studio/posts?cursor=${String(fromAsc)}`]) {
      expectValidationProblem(await app.inject({ method: 'GET', url }), ['cursor']);
    }
  });
});

describe('GET /studio/posts cursor scope', () => {
  it('accepts a cursor from the default list on the same list with the defaults written out', async () => {
    const ids = await insertPostsUpdatedInOrder(3);
    const { app } = setup();
    const cursor = (await app.inject({ method: 'GET', url: '/studio/posts?limit=2' })).json<StudioPage>().nextCursor;

    const res = await app.inject({ method: 'GET', url: `/studio/posts?sort=date&order=desc&limit=2&cursor=${String(cursor)}` });

    expect(res.statusCode).toBe(200);
    expect(res.json<StudioPage>().items.map((item) => item.id)).toEqual([ids[0]]);
  });

  it('rejects a public list cursor on the studio list, and a studio cursor on the public list', async () => {
    const { app } = setup();
    for (const slug of ['a', 'b']) {
      const post = await createPost(app, { slug });
      await app.inject({ method: 'PUT', url: `/studio/posts/${String(post.id)}/publication` });
    }
    const publicCursor = (await app.inject({ method: 'GET', url: '/posts?limit=1' })).json<StudioPage>().nextCursor;
    const studioCursor = (await app.inject({ method: 'GET', url: '/studio/posts?sort=publishedAt&limit=1' })).json<StudioPage>().nextCursor;
    expect(publicCursor).toEqual(expect.any(String));
    expect(studioCursor).toEqual(expect.any(String));

    expectValidationProblem(await app.inject({ method: 'GET', url: `/studio/posts?sort=publishedAt&cursor=${String(publicCursor)}` }), ['cursor']);
    expectValidationProblem(await app.inject({ method: 'GET', url: `/posts?cursor=${String(studioCursor)}` }), ['cursor']);
  });
});

describe('GET /studio/posts/{id}', () => {
  it('returns the post', async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({ method: 'GET', url: `/studio/posts/${String(post.id)}` });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual(post);
  });

  it.each(['00000000-0000-4000-8000-000000000000', 'not-a-uuid'])(
    'returns 404 for unknown id %s',
    async (id) => {
      const { app } = setup();
      await createPost(app);

      const res = await app.inject({ method: 'GET', url: `/studio/posts/${id}` });

      expectNotFoundProblem(res);
    },
  );
});

describe('a post body is Markdown source, stored unchanged', () => {
  // Leading and trailing blank lines, a Markdown heading, emphasis and raw HTML.
  const markdown = '\n\n# Title\n\n**bold** <b>raw</b>\n\n';

  it('comes back byte for byte from the owner and public reads', async () => {
    const { app } = setup();
    const post = await createPost(app, { body: markdown });

    const owner = await app.inject({ method: 'GET', url: `/studio/posts/${String(post.id)}` });
    expect(owner.json<{ body: string }>().body).toBe(markdown);

    const published = await app.inject({ method: 'PUT', url: `/studio/posts/${String(post.id)}/publication` });
    expect(published.statusCode).toBe(200);
    const pub = await app.inject({ method: 'GET', url: `/posts/${validPost.slug}` });
    expect(pub.statusCode).toBe(200);
    expect(pub.json<{ body: string }>().body).toBe(markdown);
  });
});

describe('DELETE /studio/posts/{id}', () => {
  it('returns 204, then GET is 404 and the list omits it, and a repeated DELETE is 404', async () => {
    const { app } = setup();
    const keep = await createPost(app, { slug: 'keep' });
    const post = await createPost(app);
    const url = `/studio/posts/${String(post.id)}`;

    const res = await app.inject({ method: 'DELETE', url });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expectNotFoundProblem(await app.inject({ method: 'GET', url }));
    const listed = (await app.inject({ method: 'GET', url: '/studio/posts' })).json<{ items: { id: string }[] }>();
    expect(listed.items.map((item) => item.id)).toEqual([keep.id]);
    expectNotFoundProblem(await app.inject({ method: 'DELETE', url }));
  });

  it('accepts a JSON content type with an empty body', async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({
      method: 'DELETE',
      url: `/studio/posts/${String(post.id)}`,
      headers: { 'content-type': 'application/json' },
    });

    expect(res.statusCode).toBe(204);
  });

  it('slug of a deleted post can be reused', async () => {
    const { app } = setup();
    const post = await createPost(app);
    expect((await app.inject({ method: 'DELETE', url: `/studio/posts/${String(post.id)}` })).statusCode).toBe(204);

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: validPost });

    expect(res.statusCode).toBe(201);
  });
});

describe('PATCH /studio/posts/{id}', () => {
  it('title only leaves slug and body unchanged and moves updatedAt', async () => {
    const { app } = setup();
    const post = await createPost(app);
    const url = `/studio/posts/${String(post.id)}`;
    // Make sure the change happens in a later millisecond than the create.
    await new Promise((resolve) => setTimeout(resolve, 5));

    const res = await app.inject({ method: 'PATCH', url, payload: { title: 'New title' } });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const changed = res.json<Record<string, unknown>>();
    expect(changed).toEqual({ ...post, title: 'New title', updatedAt: changed.updatedAt });
    expect(Date.parse(String(changed.updatedAt))).toBeGreaterThan(Date.parse(String(post.updatedAt)));
    expect((await app.inject({ method: 'GET', url })).json()).toEqual(changed);
  });

  it('changes slug and body together', async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({
      method: 'PATCH',
      url: `/studio/posts/${String(post.id)}`,
      payload: { slug: 'new-slug', body: '' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: post.id, title: post.title, slug: 'new-slug', body: '' });
  });

  it("with the post's own slug returns 200", async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({
      method: 'PATCH',
      url: `/studio/posts/${String(post.id)}`,
      payload: { slug: post.slug },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: post.id, slug: post.slug });
  });
});

describe('PATCH /studio/posts/{id} errors leave the post unchanged', () => {
  async function setupWithPost() {
    const ctx = setup();
    const post = await createPost(ctx.app);
    const url = `/studio/posts/${String(post.id)}`;
    const expectUnchanged = async () => {
      expect((await ctx.app.inject({ method: 'GET', url })).json()).toEqual(post);
    };
    return { ...ctx, post, url, expectUnchanged };
  }

  it('returns 404 for an unknown id', async () => {
    const { app, expectUnchanged } = await setupWithPost();

    const res = await app.inject({ method: 'PATCH', url: '/studio/posts/not-a-post', payload: { title: 'X' } });

    expectNotFoundProblem(res);
    await expectUnchanged();
  });

  it('returns 400 for an empty object', async () => {
    const { app, url, expectUnchanged } = await setupWithPost();

    const res = await app.inject({ method: 'PATCH', url, payload: {} });

    expectValidationProblem(res, ['']);
    await expectUnchanged();
  });

  it.each([
    [{ slug: 'Bad Slug' }, ['slug']],
    [{ title: '   ' }, ['title']],
    [{ title: '' }, ['title']],
    [{ title: 42 }, ['title']],
    [{ slug: null }, ['slug']],
    [{ body: null }, ['body']],
    [{ body: 42 }, ['body']],
    [{ title: 'Fine', slug: '-bad' }, ['slug']],
  ])('returns 400 for invalid value %j', async (payload, fields) => {
    const { app, url, expectUnchanged } = await setupWithPost();

    const res = await app.inject({ method: 'PATCH', url, payload });

    expectValidationProblem(res, fields);
    await expectUnchanged();
  });

  it.each(['status', 'id', 'createdAt', 'updatedAt'])('returns 400 for the field %s', async (field) => {
    const { app, url, expectUnchanged } = await setupWithPost();

    const res = await app.inject({ method: 'PATCH', url, payload: { title: 'X', [field]: 'x' } });

    expectValidationProblem(res, [field]);
    await expectUnchanged();
  });

  it('returns 409 when another post has the slug', async () => {
    const { app } = setup();
    await createPost(app, { slug: 'first' });
    const second = await createPost(app, { slug: 'second', title: 'Second' });
    const url = `/studio/posts/${String(second.id)}`;

    const res = await app.inject({ method: 'PATCH', url, payload: { slug: 'first', title: 'Changed' } });

    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Conflict', status: 409 });
    expect((await app.inject({ method: 'GET', url })).json()).toEqual(second);
  });
});

describe('problem bodies carry instance', () => {
  it('validation error has instance /posts', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: {} });

    expect(res.json()).toMatchObject({ status: 400, instance: '/studio/posts' });
  });

  it('409 has instance /posts', async () => {
    const { app } = setup();
    await createPost(app);

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: validPost });

    expect(res.json()).toMatchObject({ status: 409, instance: '/studio/posts' });
  });

  it('404 for an unknown post has its path as instance', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'GET', url: '/studio/posts/nope' });

    expect(res.json()).toMatchObject({ status: 404, instance: '/studio/posts/nope' });
  });
});

describe('internal fields never leave the server', () => {
  // The real store, with an internal field added to every post it returns,
  // as a database row might carry one. Only the response schema stands
  // between that field and the client.
  function leakyStore(): PostStore {
    const inner = createPostgresPostStore(testDatabase());
    const withNote = <T extends object>(post: T): T => Object.assign({ internalNote: 'do not publish' }, post);
    return {
      listStudioPosts: async (query) => {
        const page = await inner.listStudioPosts(query);
        return { ...page, items: page.items.map(withNote) };
      },
      get: async (id) => {
        const post = await inner.get(id);
        return post && withNote(post);
      },
      create: async (input) => {
        const result = await inner.create(input);
        return result.ok ? { ok: true, post: withNote(result.post) } : result;
      },
      update: async (id, changes) => {
        const result = await inner.update(id, changes);
        return result.ok ? { ok: true, post: withNote(result.post) } : result;
      },
      publish: async (id) => {
        const post = await inner.publish(id);
        return post && withNote(post);
      },
      setTags: async (id, tags) => {
        const result = await inner.setTags(id, tags);
        return result.ok ? { ok: true, post: withNote(result.post) } : result;
      },
      listPublicTags: async () => (await inner.listPublicTags()).map((tag) => Object.assign({ internalNote: 'do not publish' }, tag)),
      listPublishedPostsWithTag: async (slug, page) => {
        const result = await inner.listPublishedPostsWithTag(slug, page);
        return { ...result, items: result.items.map((item) => Object.assign({ internalNote: 'do not publish' }, item)) };
      },
      listPublishedPosts: async (page) => {
        const result = await inner.listPublishedPosts(page);
        return { ...result, items: result.items.map((item) => Object.assign({ internalNote: 'do not publish' }, item)) };
      },
      getPublishedPost: async (slug) => {
        const post = await inner.getPublishedPost(slug);
        return post && Object.assign({ internalNote: 'do not publish', id: 'internal-id', status: 'published' }, post);
      },
      countStudioPosts: async (query) => Object.assign({ internalNote: 'do not publish' }, await inner.countStudioPosts(query)),
      unpublish: (id) => inner.unpublish(id),
      remove: (id) => inner.remove(id),
    };
  }

  it('drops a field the store adds from every route that returns posts or tags', async () => {
    const app = buildApp({ auth: testAuth(),  store: leakyStore() });

    const created = await app.inject({ method: 'POST', url: '/studio/posts', payload: validPost });
    const id = created.json<{ id: string }>().id;
    const responses = [
      created,
      await app.inject({ method: 'GET', url: '/studio/posts' }),
      await app.inject({ method: 'GET', url: `/studio/posts/${id}` }),
      await app.inject({ method: 'PATCH', url: `/studio/posts/${id}`, payload: { title: 'Changed' } }),
    ];

    responses.push(
      await app.inject({ method: 'PUT', url: `/studio/posts/${id}/tags`, payload: { tags: ['Go'] } }),
      await app.inject({ method: 'PUT', url: `/studio/posts/${id}/publication` }),
      await app.inject({ method: 'GET', url: '/tags' }),
      await app.inject({ method: 'GET', url: '/tags/go/posts' }),
      await app.inject({ method: 'GET', url: '/posts' }),
    );
    const publicPost = await app.inject({ method: 'GET', url: '/posts/hello-world' });
    responses.push(publicPost, await app.inject({ method: 'GET', url: '/studio/posts/counts' }));

    expect(responses.map((res) => res.statusCode)).toEqual([201, 200, 200, 200, 200, 200, 200, 200, 200, 200, 200]);
    // The public post also drops the id and status the store may hold.
    expect(Object.keys(publicPost.json<object>()).toSorted((a, b) => a.localeCompare(b))).toEqual(['body', 'publishedAt', 'slug', 'tags', 'title']);
    for (const res of responses) {
      expect(res.body).not.toContain('internalNote');
      expect(res.body).not.toContain('do not publish');
    }
  });
});

describe('a body with thousands of unknown fields', () => {
  it('gets 20 errors, a detail with the total and a small body', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    const payload: Record<string, string> = { title: 'Hello', slug: 'hello', body: '' };
    for (let i = 0; i < 10_000; i++) payload[`extra${i}`] = 'x';

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload });

    expect(res.statusCode).toBe(400);
    const problem = res.json<{ detail: string; errors: { field: string }[] }>();
    expect(problem.errors).toHaveLength(20);
    expect(problem.errors[0]).toMatchObject({ field: 'extra0' });
    expect(problem.detail).toBe('The body has 10000 invalid fields; the first 20 are listed.');
    expect(res.body.length).toBeLessThan(4_000);
  });
});

describe('the errors cap at its edge', () => {
  function withUnknownFields(count: number) {
    const payload: Record<string, string> = { title: 'Hello', slug: 'hello', body: '' };
    for (let i = 0; i < count; i++) payload[`extra${i}`] = 'x';
    return payload;
  }

  it('lists all 20 with the plain detail when exactly 20 fields are invalid', async () => {
    const res = await buildApp({ auth: testAuth(),  store: testStore() }).inject({ method: 'POST', url: '/studio/posts', payload: withUnknownFields(20) });

    expect(res.json()).toMatchObject({ detail: 'The body is invalid.' });
    expect(res.json<{ errors: unknown[] }>().errors).toHaveLength(20);
  });

  it('lists 20 and gives the total when 21 fields are invalid', async () => {
    const res = await buildApp({ auth: testAuth(),  store: testStore() }).inject({ method: 'POST', url: '/studio/posts', payload: withUnknownFields(21) });

    expect(res.json()).toMatchObject({ detail: 'The body has 21 invalid fields; the first 20 are listed.' });
    expect(res.json<{ errors: unknown[] }>().errors).toHaveLength(20);
  });
});

describe('route rejections in the log', () => {
  const rejected = (lines: Record<string, unknown>[]) => lines.filter((line) => line.msg === 'request rejected');
  const post = { title: 'Hello', slug: 'hello', body: '' };

  it('a missing post logs exactly one rejection line with 404 and the path', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    await app.inject({ method: 'GET', url: '/studio/posts/not-there' });

    expect(rejected(lines)).toMatchObject([{ status: 404, path: '/studio/posts/not-there' }]);
  });

  it('a taken slug logs exactly one rejection line with 409', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    await app.inject({ method: 'POST', url: '/studio/posts', payload: post });

    await app.inject({ method: 'POST', url: '/studio/posts', payload: post });

    expect(rejected(lines)).toMatchObject([{ status: 409, path: '/studio/posts' }]);
  });

  it('a validation error still logs exactly one rejection line', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    await app.inject({ method: 'POST', url: '/studio/posts', payload: {} });

    expect(rejected(lines)).toHaveLength(1);
  });
});

describe('a very long unknown field name', () => {
  it('comes back cut to 200 characters in a small body', async () => {
    const name = 'a'.repeat(900_000);
    const payload = { title: 'Hello', slug: 'hello', body: '', [name]: 'x' };

    const res = await buildApp({ auth: testAuth(),  store: testStore() }).inject({ method: 'POST', url: '/studio/posts', payload });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ errors: { field: string }[] }>().errors).toEqual([{ field: 'a'.repeat(200), message: 'is not an allowed field' }]);
    expect(res.body.length).toBeLessThan(2_000);
  });

  it('still counts two long names with the same start as two fields', async () => {
    const start = 'a'.repeat(300);
    const payload = { title: 'Hello', slug: 'hello', body: '', [`${start}1`]: 'x', [`${start}2`]: 'x' };

    const res = await buildApp({ auth: testAuth(),  store: testStore() }).inject({ method: 'POST', url: '/studio/posts', payload });

    expect(res.json<{ errors: unknown[] }>().errors).toHaveLength(2);
  });
});

// Postgres can't store U+0000 in text, so it's rejected at validation rather
// than failing in the database as a 500 (posts spec, "Post field rules").
describe('the NUL character', () => {
  const nul = '\u0000';

  it('POST with a title containing NUL gives 400 naming title, and no post is created', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...validPost, title: `Hello${nul}` } });
    expectValidationProblem(res, ['title']);
    expect(messageFor(res, 'title')).toContain('NUL');
    const list = await app.inject({ method: 'GET', url: '/studio/posts' });
    expect(list.json()).toEqual({ items: [], nextCursor: null });
  });

  it('PATCH with a body containing NUL gives 400 naming body, and the post is unchanged', async () => {
    const { app } = setup();
    const created = await app.inject({ method: 'POST', url: '/studio/posts', payload: validPost });
    const { id } = created.json<Post>();
    const res = await app.inject({ method: 'PATCH', url: `/studio/posts/${id}`, payload: { body: `a${nul}b` } });
    expectValidationProblem(res, ['body']);
    expect(messageFor(res, 'body')).toContain('NUL');
    const after = await app.inject({ method: 'GET', url: `/studio/posts/${id}` });
    expect(after.json()).toEqual(created.json());
  });

  // Letters ending in NUL once made the title pattern backtrack quadratically
  // (about 3.6 s here). allErrors runs `pattern` even after `maxLength` fails.
  it('rejects a huge title ending in NUL quickly', { timeout: 30_000 }, async () => {
    const { app } = setup();
    const title = 'a'.repeat(50_000) + nul;

    const started = performance.now();
    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...validPost, title } });
    const elapsedMs = performance.now() - started;

    expectValidationProblem(res, ['title']);
    expect(elapsedMs).toBeLessThan(500);
  });

  it('a slug containing NUL gives 400 naming slug', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...validPost, slug: `hello${nul}` } });
    expectValidationProblem(res, ['slug']);
  });

  it('still accepts a title with a visible character and no NUL', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { ...validPost, title: ' x ' } });
    expect(res.statusCode).toBe(201);
  });
});

describe('posts in Postgres', () => {
  it.each(['abc', '0190A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B', '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5bc'])(
    'GET with id %s gives 404 and logs no error',
    async (id) => {
      const { logger, errorLines } = captureLogs();
      const app = buildApp({ auth: testAuth(),  logger, store: createPostgresPostStore(testDatabase()) });

      const res = await app.inject({ method: 'GET', url: `/studio/posts/${id}` });

      expectNotFoundProblem(res);
      expect(errorLines()).toEqual([]);
    },
  );

  it('a post created through one app is returned by another on the same database', async () => {
    const first = setup();
    const post = await createPost(first.app);
    await first.app.close();

    const otherPool = separateTestDatabase({});
    try {
      const second = buildApp({ auth: testAuth(),  store: createPostgresPostStore(otherPool) });
      const res = await second.inject({ method: 'GET', url: `/studio/posts/${String(post.id)}` });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual(post);
    } finally {
      await otherPool.destroy();
    }
  });

  it('returns each post with its stored status', async () => {
    const db = testDatabase();
    const published = await db
      .insertInto('posts')
      .values({ slug: 'out', title: 'Out', status: 'published', published_at: sql<Date>`now()` })
      .returning('id')
      .executeTakeFirstOrThrow();
    const draft = await db.insertInto('posts').values({ slug: 'wip', title: 'Wip' }).returning('id').executeTakeFirstOrThrow();
    const { app } = setup();

    const one = await app.inject({ method: 'GET', url: `/studio/posts/${published.id}` });
    const other = await app.inject({ method: 'GET', url: `/studio/posts/${draft.id}` });

    expect(one.json()).toMatchObject({ status: 'published' });
    expect(other.json()).toMatchObject({ status: 'draft' });
  });

  it('creates with the same slug at once: one 201, the rest 409, one post stored', async () => {
    const { app } = setup();
    // Open all ten pooled connections first (each held 50 ms, so the pool
    // can't reuse one). Otherwise the first request finishes while the pool
    // is still connecting for the others, and nothing actually overlaps.
    await Promise.all(Array.from({ length: 10 }, () => sql`SELECT pg_sleep(0.05)`.execute(testDatabase())));
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        app.inject({ method: 'POST', url: '/studio/posts', payload: { ...validPost, title: `Title ${i}` } }),
      ),
    );

    const codes = results.map((res) => res.statusCode);
    expect(codes.filter((code) => code === 201)).toHaveLength(1);
    expect(codes.filter((code) => code === 409)).toHaveLength(9);
    expect((await app.inject({ method: 'GET', url: '/studio/posts' })).json<{ items: Post[] }>().items).toHaveLength(1);
  });

  it('two PATCHes giving two posts the same slug at once: one 409', async () => {
    const { app } = setup();
    const a = await createPost(app, { slug: 'a' });
    const b = await createPost(app, { slug: 'b' });
    await Promise.all(Array.from({ length: 2 }, () => sql`SELECT pg_sleep(0.05)`.execute(testDatabase())));

    const results = await Promise.all([
      app.inject({ method: 'PATCH', url: `/studio/posts/${String(a.id)}`, payload: { slug: 'same' } }),
      app.inject({ method: 'PATCH', url: `/studio/posts/${String(b.id)}`, payload: { slug: 'same' } }),
    ]);

    expect(results.map((res) => res.statusCode).toSorted((x, y) => x - y)).toEqual([200, 409]);
  });
});

describe('when the database misbehaves', { timeout: 15_000 }, () => {
  /** A TCP server that accepts connections and never answers. */
  async function silentServer() {
    const server = net.createServer(() => {});
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as net.AddressInfo;
    return { url: `postgres://mandrii:pw@127.0.0.1:${port}/silent_test`, close: () => server.close() };
  }

  it('GET /studio/posts with a database that never answers gives 500 problem+json within 10 s', async () => {
    const silent = await silentServer();
    const db = createDatabase(silent.url);
    try {
      const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(db) });
      const started = Date.now();

      const res = await app.inject({ method: 'GET', url: '/studio/posts' });

      expect(res.statusCode).toBe(500);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(Date.now() - started).toBeLessThan(10_000);
    } finally {
      await db.destroy();
      silent.close();
    }
  });

  it('GET /studio/posts while posts is locked gives 500 once the statement timeout passes', async () => {
    const db = separateTestDatabase({ statementTimeoutMs: 300 });
    const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(db) });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked = () => {};
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    const lock = testDatabase()
      .transaction()
      .execute(async (trx) => {
        await sql`LOCK TABLE posts IN ACCESS EXCLUSIVE MODE`.execute(trx);
        locked();
        await held;
      });
    try {
      await isLocked;
      const started = Date.now();
      const res = await app.inject({ method: 'GET', url: '/studio/posts' });
      expect(res.statusCode).toBe(500);
      // The server cancels at 300 ms; without that, only the 6 s client timer would.
      expect(Date.now() - started).toBeLessThan(2_000);
    } finally {
      release();
      await lock;
      await db.destroy();
    }
  });

  it('recovers after the database ends every API connection', async () => {
    const applicationName = `recover-${randomUUID()}`;
    let dropped = 0;
    const db = separateTestDatabase({ applicationName, onPoolError: () => (dropped += 1) });
    try {
      const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(db) });
      // Open two connections at once, so two sit idle in the pool afterwards.
      await Promise.all([1, 2].map(() => sql`SELECT pg_sleep(0.05)`.execute(db)));

      const { rows } = await sql<{ ended: boolean }>`
        SELECT pg_terminate_backend(pid) AS ended FROM pg_stat_activity
        WHERE application_name = ${applicationName}`.execute(testDatabase());
      expect(rows).toHaveLength(2);
      // As in a real restart, the request comes after the pool has heard that
      // its connections are gone (the database is back by then).
      await waitFor(() => dropped === 2, 'the pool to drop both connections');
      const res = await app.inject({ method: 'GET', url: '/studio/posts' });

      expect(res.statusCode).toBe(200);
    } finally {
      await db.destroy();
    }
  });
});

describe('publishedAt and tags in the representation', () => {
  /** Stores a post with the given tags, linked through the database. */
  async function postWithTags(slug: string, tags: { slug: string; name: string }[]): Promise<string> {
    const db = testDatabase();
    const post = await db.insertInto('posts').values({ slug, title: slug }).returning('id').executeTakeFirstOrThrow();
    for (const tag of tags) {
      const row = await db
        .insertInto('tags')
        .values(tag)
        .onConflict((conflict) => conflict.column('slug').doUpdateSet({ name: tag.name }))
        .returning('id')
        .executeTakeFirstOrThrow();
      await db.insertInto('post_tags').values({ post_id: post.id, tag_id: row.id }).execute();
    }
    return post.id;
  }

  const mixedCase = [
    { slug: 'banana', name: 'Banana' },
    { slug: 'apple', name: 'apple' },
    { slug: 'cherry', name: 'cherry' },
  ];
  const sortedTags = [
    { slug: 'apple', name: 'apple' },
    { slug: 'banana', name: 'Banana' },
    { slug: 'cherry', name: 'cherry' },
  ];

  it('a draft that was never published has publishedAt null, written as null in the JSON', async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({ method: 'GET', url: `/studio/posts/${String(post.id)}` });

    expect(res.body).toContain('"publishedAt":null');
    expect(res.body).toContain('"tags":[]');
  });

  it('shows the stored published_at as an ISO time', async () => {
    const row = await testDatabase()
      .insertInto('posts')
      .values({ slug: 'out', title: 'Out', status: 'published', published_at: '2026-01-05T10:30:00.123Z' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const { app } = setup();

    const res = await app.inject({ method: 'GET', url: `/studio/posts/${row.id}` });

    expect(res.json()).toMatchObject({ status: 'published', publishedAt: '2026-01-05T10:30:00.123Z' });
  });

  it('a post with three tags lists, reads and changes with them sorted by lowercase name', async () => {
    const id = await postWithTags('tagged', mixedCase);
    const { app } = setup();

    const list = await app.inject({ method: 'GET', url: '/studio/posts' });
    const one = await app.inject({ method: 'GET', url: `/studio/posts/${id}` });
    const changed = await app.inject({ method: 'PATCH', url: `/studio/posts/${id}`, payload: { title: 'Changed' } });

    expect(list.json<{ items: { tags: unknown }[] }>().items[0]?.tags).toEqual(sortedTags);
    expect(one.json<{ tags: unknown }>().tags).toEqual(sortedTags);
    expect(changed.json<{ tags: unknown }>().tags).toEqual(sortedTags);
  });

  it.each([3, 10])('GET /studio/posts for %i tagged posts runs one query', async (count) => {
    for (let i = 0; i < count; i++) await postWithTags(`post-${i}`, mixedCase);
    const logged = loggedTestDatabase();
    try {
      const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(logged.db) });

      const res = await app.inject({ method: 'GET', url: '/studio/posts' });

      expect(res.json<{ items: unknown[] }>().items).toHaveLength(count);
      expect(logged.queries).toHaveLength(1);
    } finally {
      await logged.destroy();
    }
  });
});

describe('a write waits for the post it changes', () => {
  it('a PATCH waits while another transaction holds the post, then succeeds', async () => {
    const { app } = setup();
    const post = await createPost(app);
    const holder = separateTestDatabase({ applicationName: 'test-holder' });
    try {
      let patch: Promise<LightMyRequestResponse> | undefined;
      await holder.transaction().execute(async (trx) => {
        await sql`SELECT 1 FROM posts WHERE id = ${String(post.id)} FOR UPDATE`.execute(trx);
        patch = app.inject({ method: 'PATCH', url: `/studio/posts/${String(post.id)}`, payload: { title: 'Changed' } });
        await waitUntilBlocked(testDatabase(), await backendPid(trx));
      });

      const res = await patch;

      expect(res?.statusCode).toBe(200);
      expect(res?.json()).toMatchObject({ title: 'Changed' });
    } finally {
      await holder.destroy();
    }
  });
});
