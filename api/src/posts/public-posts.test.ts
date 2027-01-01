import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import { createDraft, expectNotFound } from '../testing/post-helpers.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ auth: testAuth(),  store: testStore() });
}

type App = ReturnType<typeof setup>;

/** A published post with this slug and tags. Returns its id. */
async function published(app: App, slug: string, tags: string[] = []): Promise<string> {
  const draft = await createDraft(app, slug);
  if (tags.length > 0) await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/tags`, payload: { tags } });
  await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });
  return draft.id;
}

async function unpublish(app: App, id: string): Promise<void> {
  await app.inject({ method: 'DELETE', url: `/studio/posts/${id}/publication` });
}

/** Sets the publication time directly, so tests control the order. */
async function setPublishedAt(id: string, at: string): Promise<void> {
  await sql`UPDATE posts SET published_at = ${at}::timestamptz WHERE id = ${id}`.execute(testDatabase());
}

describe('a published post without a title', () => {
  it('has title null in the list and on its own read', async () => {
    const app = setup();
    const id = await published(app, 'sea-walk');
    await sql`UPDATE posts SET title = NULL WHERE id = ${id}`.execute(testDatabase());

    const list = await app.inject({ method: 'GET', url: '/posts' });
    const one = await app.inject({ method: 'GET', url: '/posts/sea-walk' });

    expect(list.json()).toMatchObject({ items: [{ slug: 'sea-walk', title: null }] });
    expect(one.statusCode).toBe(200);
    expect(one.json()).toMatchObject({ slug: 'sea-walk', title: null });
  });
});

describe('GET /posts/{slug}', () => {
  it('a published post responds 200 with exactly slug, title, body, publishedAt and tags', async () => {
    const app = setup();
    const id = await published(app, 'hello-world', ['Go']);
    await sql`UPDATE posts SET body = 'First post.' WHERE id = ${id}`.execute(testDatabase());
    await setPublishedAt(id, '2026-01-05T10:00:00Z');

    const res = await app.inject({ method: 'GET', url: '/posts/hello-world' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      slug: 'hello-world',
      title: 'Post hello-world',
      body: 'First post.',
      publishedAt: '2026-01-05T10:00:00.000Z',
      tags: [{ slug: 'go', name: 'Go' }],
    });
  });

  it('a draft, an unpublished post and an unknown slug get the same 404, which says nothing about drafts', async () => {
    const app = setup();
    await createDraft(app, 'secret');
    await unpublish(app, await published(app, 'was-public'));

    const responses = await Promise.all(
      ['secret', 'was-public', 'nothing'].map((slug) => app.inject({ method: 'GET', url: `/posts/${slug}` })),
    );

    for (const res of responses) expectNotFound(res);
    expect(responses.map((res) => res.json<{ detail: string }>().detail)).toEqual([
      'No published post has the slug "secret".',
      'No published post has the slug "was-public".',
      'No published post has the slug "nothing".',
    ]);
  });

  // Before the move, GET /posts/{id} was the owner read and returned drafts. An id is
  // also a valid slug, so it must reach the slug lookup and nothing that reads by id.
  it('a post id, of a draft or a published post, is not a slug: the same 404 as an unknown slug', async () => {
    const app = setup();
    const draft = await createDraft(app, 'secret');
    const publishedId = await published(app, 'public');

    for (const id of [draft.id, publishedId]) {
      const res = await app.inject({ method: 'GET', url: `/posts/${id}` });
      expectNotFound(res);
      expect(res.json()).toMatchObject({ detail: `No published post has the slug "${id}".` });
      expect(res.body).not.toContain('Post secret');
      expect(res.body).not.toContain('Post public');
    }
  });

  it.each(['Not%20A%20Slug', '%00', '-bad-', 'UPPER'])('a value that can not be a slug (%s) gets a 404, not a database error', async (slug) => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: `/posts/${slug}` });

    expectNotFound(res);
  });

  it('a slug over 100 characters gets 414 problem+json', async () => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: `/posts/${'a'.repeat(101)}` });

    expect(res.statusCode).toBe(414);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  });
});

interface Page {
  items: { slug: string; title: string | null; publishedAt: string; tags: { slug: string; name: string }[] }[];
  nextCursor: string | null;
}

/** Publishes posts named p1, p2, ... one minute apart, so p1 is the oldest. Returns their ids. */
async function publishMany(app: App, count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let n = 1; n <= count; n++) {
    const id = await published(app, `p${String(n)}`);
    await setPublishedAt(id, new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString());
    ids.push(id);
  }
  return ids;
}

/** GETs a list page, asserting it is a 200. */
async function getPage(app: App, url: string): Promise<Page> {
  const res = await app.inject({ method: 'GET', url });
  expect(res.statusCode).toBe(200);
  return res.json<Page>();
}

function slugs(page: Page): string[] {
  return page.items.map((item) => item.slug);
}

describe('GET /posts', () => {
  it('lists published posts newest first, as summaries, with no next page', async () => {
    const app = setup();
    const older = await published(app, 'older', ['Go']);
    const newer = await published(app, 'newer');
    await createDraft(app, 'draft');
    await setPublishedAt(older, '2026-01-01T00:00:00Z');
    await setPublishedAt(newer, '2026-01-05T00:00:00Z');

    const res = await app.inject({ method: 'GET', url: '/posts' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      items: [
        { slug: 'newer', title: 'Post newer', publishedAt: '2026-01-05T00:00:00.000Z', tags: [] },
        { slug: 'older', title: 'Post older', publishedAt: '2026-01-01T00:00:00.000Z', tags: [{ slug: 'go', name: 'Go' }] },
      ],
      nextCursor: null,
    });
  });

  it('with only drafts, responds 200 with no items and no next page', async () => {
    const app = setup();
    await createDraft(app, 'draft');

    const res = await app.inject({ method: 'GET', url: '/posts' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [], nextCursor: null });
  });

  it('an unpublished post leaves the list', async () => {
    const app = setup();
    await published(app, 'stays');
    await unpublish(app, await published(app, 'goes'));

    expect(slugs(await getPage(app, '/posts'))).toEqual(['stays']);
  });

  it('gives 20 posts per page by default, with a cursor for the rest', async () => {
    const app = setup();
    await publishMany(app, 25);

    const page = await getPage(app, '/posts');

    expect(slugs(page)).toEqual(Array.from({ length: 20 }, (_, i) => `p${String(25 - i)}`));
    expect(page.nextCursor).toEqual(expect.any(String));
  });
});

/** Follows nextCursor from `url` to the end, returning every page. */
async function walk(app: App, url: string): Promise<Page[]> {
  const pages: Page[] = [];
  let next: string | null = url;
  while (next !== null && pages.length < 50) {
    const page = await getPage(app, next);
    pages.push(page);
    const separator = url.includes('?') ? '&' : '?';
    next = page.nextCursor === null ? null : `${url}${separator}cursor=${page.nextCursor}`;
  }
  return pages;
}

describe('GET /posts pages', () => {
  it('the cursor returns the posts after the first page', async () => {
    const app = setup();
    await publishMany(app, 25);
    const first = await getPage(app, '/posts');

    const second = await getPage(app, `/posts?cursor=${String(first.nextCursor)}`);

    expect(slugs(second)).toEqual(['p5', 'p4', 'p3', 'p2', 'p1']);
    expect(second.nextCursor).toBeNull();
  });

  it('the client chooses the page size', async () => {
    const app = setup();
    await publishMany(app, 3);

    const page = await getPage(app, '/posts?limit=2');

    expect(slugs(page)).toEqual(['p3', 'p2']);
    expect(page.nextCursor).toEqual(expect.any(String));
  });

  it('pages of 1 and of 100 are allowed', async () => {
    const app = setup();
    await publishMany(app, 101);

    const smallest = await getPage(app, '/posts?limit=1');
    const largest = await getPage(app, '/posts?limit=100');

    expect(slugs(smallest)).toEqual(['p101']);
    expect(largest.items).toHaveLength(100);
    expect(largest.items.at(-1)?.slug).toBe('p2');
    expect([smallest.nextCursor, largest.nextCursor]).toEqual([expect.any(String), expect.any(String)]);
  });

  it('a full last page has no next page', async () => {
    const app = setup();
    await publishMany(app, 4);

    const pages = await walk(app, '/posts?limit=2');

    expect(pages.map(slugs)).toEqual([['p4', 'p3'], ['p2', 'p1']]);
    expect(pages[1]?.nextCursor).toBeNull();
  });

  it.each([
    ['exactly the same time', '2026-01-01T10:00:00.123456Z', '2026-01-01T10:00:00.123456Z'],
    ['times inside one millisecond', '2026-01-01T10:00:00.123456Z', '2026-01-01T10:00:00.123457Z'],
  ])('two posts published at %s each appear on exactly one page', async (_case, firstAt, secondAt) => {
    const app = setup();
    const [first, second] = await publishMany(app, 2);
    await setPublishedAt(String(first), firstAt);
    await setPublishedAt(String(second), secondAt);

    const pages = await walk(app, '/posts?limit=1');

    expect(pages.map(slugs).flat().toSorted((a, b) => a.localeCompare(b))).toEqual(['p1', 'p2']);
    expect(pages).toHaveLength(2);
  });

  it('a post unpublished between pages does not stop the next page', async () => {
    const app = setup();
    const ids = await publishMany(app, 4);
    const first = await getPage(app, '/posts?limit=2');
    expect(slugs(first)).toEqual(['p4', 'p3']);
    await unpublish(app, String(ids[2]));

    const second = await getPage(app, `/posts?limit=2&cursor=${String(first.nextCursor)}`);

    expect(slugs(second)).toEqual(['p2', 'p1']);
  });
});

/** Asserts a 400 problem+json whose `errors` name exactly `field`, with this message. */
function expectBadParameter(res: Awaited<ReturnType<App['inject']>>, field: string, message: string) {
  expect(res.statusCode).toBe(400);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.json()).toMatchObject({ status: 400, errors: [{ field, message }] });
}

const limitMessage = 'must be a whole number from 1 to 100';
const cursorMessage = 'must be a cursor returned as nextCursor';

/** base64url JSON, shaped like a cursor or not. */
function rawCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('GET /posts paging parameters', () => {
  it.each(['0', '101', '010', '-1', '1.5', 'abc', ''])('limit=%s gets 400 naming limit', async (limit) => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: `/posts?limit=${limit}` });

    expectBadParameter(res, 'limit', limitMessage);
  });

  it.each([
    ['plain text', 'abc'],
    ['an empty value', ''],
    ['characters outside base64url', 'a+b/c='],
    ['JSON that is not a position', rawCursor({ s: 'posts', t: 'yesterday', i: 'x' })],
    ['year 0000', rawCursor({ s: 'posts', t: '0000-01-01T00:00:00.000000Z', i: '01940000-abcd-7def-8000-00000000000f' })],
  ])('a cursor that is %s gets 400 naming cursor', async (_case, cursor) => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: `/posts?cursor=${encodeURIComponent(cursor)}` });

    expectBadParameter(res, 'cursor', cursorMessage);
  });

  it('a cursor over 400 characters gets the same message as any other malformed cursor', async () => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: `/posts?cursor=${'A'.repeat(401)}` });

    expectBadParameter(res, 'cursor', cursorMessage);
  });

  it('a cursor the schema rejects and one that does not decode get the same detail', async () => {
    const app = setup();

    const bySchema = await app.inject({ method: 'GET', url: '/posts?cursor=a%2Bb' });
    const byDecoding = await app.inject({ method: 'GET', url: '/posts?cursor=abc' });

    expect(bySchema.json()).toMatchObject({ detail: 'The querystring is invalid.' });
    expect(byDecoding.json()).toMatchObject({ detail: 'The querystring is invalid.' });
  });

  it("a cursor from a tag's list gets 400 naming cursor", async () => {
    const app = setup();
    const fromTag = rawCursor({ s: 'tag:go', t: '2026-01-01T00:00:00.000000Z', i: '01940000-abcd-7def-8000-00000000000f' });

    const res = await app.inject({ method: 'GET', url: `/posts?cursor=${fromTag}` });

    expectBadParameter(res, 'cursor', cursorMessage);
  });

  it('an unknown parameter gets 400 naming it', async () => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: '/posts?page=2' });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ errors: [{ field: 'page' }] });
  });

  it.each([
    ['limit=1&limit=2', 'limit', limitMessage],
    ['cursor=abc&cursor=abd', 'cursor', cursorMessage],
  ])('a parameter sent twice (%s) gets 400 naming it, with its usual message', async (query, field, message) => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: `/posts?${query}` });

    expectBadParameter(res, field, message);
  });
});
