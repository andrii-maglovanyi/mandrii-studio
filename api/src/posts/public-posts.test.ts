import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import { createDraft, expectNotFound } from '../testing/post-helpers.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ store: testStore() });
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
  items: { slug: string; title: string; publishedAt: string; tags: { slug: string; name: string }[] }[];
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
