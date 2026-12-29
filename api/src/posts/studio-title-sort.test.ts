import type { LightMyRequestResponse } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase } from '../testing/database.js';
import { createPostgresPostStore } from './postgres-store.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ store: createPostgresPostStore(testDatabase()) });
}

let inserted = 0;

/** Inserts a post with this title (null: untitled) and returns its id. */
async function insertPost(title: string | null): Promise<string> {
  inserted += 1;
  const row = await testDatabase()
    .insertInto('posts')
    .values({ slug: `post-${String(inserted)}`, title })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

interface Page {
  items: { id: string; title: string | null }[];
  nextCursor: string | null;
}

/** Follows `nextCursor` from `url` to the last page; returns each page's titles. */
async function walkTitles(url: string): Promise<(string | null)[][]> {
  const app = setup();
  const pages: (string | null)[][] = [];
  let next: string | null = url;
  while (next !== null) {
    const res: LightMyRequestResponse = await app.inject({ method: 'GET', url: next });
    expect(res.statusCode, res.body).toBe(200);
    const page = res.json<Page>();
    pages.push(page.items.map((item) => item.title));
    next = page.nextCursor === null ? null : `${url}&cursor=${page.nextCursor}`;
    expect(pages.length).toBeLessThan(50);
  }
  return pages;
}

async function titlesFor(query: string): Promise<(string | null)[]> {
  const res: LightMyRequestResponse = await setup().inject({ method: 'GET', url: `/studio/posts?${query}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<Page>().items.map((item) => item.title);
}

describe('GET /studio/posts?sort=title', () => {
  it('lists titles A to Z in Ukrainian alphabetical order, Cyrillic before Latin', async () => {
    for (const title of ['Ґанок', 'гора', 'Єнот', 'Ера', 'Іграшка', 'Ирій', 'Banana', 'apple']) await insertPost(title);

    expect(await titlesFor('sort=title&order=asc')).toEqual(['гора', 'Ґанок', 'Ера', 'Єнот', 'Ирій', 'Іграшка', 'apple', 'Banana']);
  });

  it('lists titles Z to A by default order', async () => {
    for (const title of ['Абетка', 'Яблуко', 'Zebra']) await insertPost(title);

    expect(await titlesFor('sort=title')).toEqual(['Zebra', 'Яблуко', 'Абетка']);
  });

  it.each(['asc', 'desc'])('puts untitled posts after every titled one (%s)', async (order) => {
    await insertPost(null);
    await insertPost('Абетка');
    await insertPost(null);
    await insertPost('Яблуко');

    const titles = await titlesFor(`sort=title&order=${order}`);

    expect(titles.slice(2)).toEqual([null, null]);
    expect(new Set(titles.slice(0, 2))).toEqual(new Set(['Абетка', 'Яблуко']));
  });
});

describe('GET /studio/posts?sort=title paging', () => {
  it.each([
    ['asc', ['Абетка', 'гора', 'Ґанок', 'Ера', 'Єнот', 'apple']],
    ['desc', ['apple', 'Єнот', 'Ера', 'Ґанок', 'гора', 'Абетка']],
  ])('walks one post per page in alphabetical order (%s)', async (order, expected) => {
    for (const title of ['гора', 'Ґанок', 'Ера', 'Єнот', 'apple', 'Абетка']) await insertPost(title);

    const pages = await walkTitles(`/studio/posts?sort=title&order=${order}&limit=1`);

    expect(pages).toEqual(expected.map((title) => [title]));
  });

  it.each(['asc', 'desc'])('walks past the untitled posts, each once (%s)', async (order) => {
    const ids = [await insertPost('Абетка'), await insertPost(null), await insertPost('Яблуко'), await insertPost(null)];

    const app = setup();
    const seen: string[] = [];
    let url: string | null = `/studio/posts?sort=title&order=${order}&limit=1`;
    while (url !== null) {
      const page: Page & { items: { id: string }[] } = (await app.inject({ method: 'GET', url })).json();
      seen.push(...page.items.map((item) => item.id));
      url = page.nextCursor === null ? null : `/studio/posts?sort=title&order=${order}&limit=1&cursor=${page.nextCursor}`;
      expect(seen.length).toBeLessThan(10);
    }

    expect(seen).toHaveLength(4);
    expect(new Set(seen)).toEqual(new Set(ids));
    expect(new Set(seen.slice(2))).toEqual(new Set([ids[1], ids[3]]));
  });

  it('shows each of two posts with the same title once', async () => {
    const ids = new Set([await insertPost('Нотатки'), await insertPost('Нотатки')]);

    const app = setup();
    const first = (await app.inject({ method: 'GET', url: '/studio/posts?sort=title&limit=1' })).json<Page & { items: { id: string }[] }>();
    const second = (
      await app.inject({ method: 'GET', url: `/studio/posts?sort=title&limit=1&cursor=${String(first.nextCursor)}` })
    ).json<Page & { items: { id: string }[] }>();

    expect(new Set([...first.items, ...second.items].map((item) => item.id))).toEqual(ids);
  });

  it('starts the next page after a deleted post with the one that followed it', async () => {
    for (const title of ['Абетка', 'Ера', 'Яблуко']) await insertPost(title);
    const app = setup();
    const first = (await app.inject({ method: 'GET', url: '/studio/posts?sort=title&order=asc&limit=2' })).json<Page>();
    const ера = (await testDatabase().selectFrom('posts').select('id').where('title', '=', 'Ера').executeTakeFirstOrThrow()).id;
    await app.inject({ method: 'DELETE', url: `/studio/posts/${ера}` });

    const next = await app.inject({ method: 'GET', url: `/studio/posts?sort=title&order=asc&limit=2&cursor=${String(first.nextCursor)}` });

    expect(next.statusCode, next.body).toBe(200);
    expect(next.json<Page>().items.map((item) => item.title)).toEqual(['Яблуко']);
  });

  it('rejects a title cursor sent with another sort', async () => {
    for (const title of ['Абетка', 'Яблуко']) await insertPost(title);
    const app = setup();
    const cursor = (await app.inject({ method: 'GET', url: '/studio/posts?sort=title&limit=1' })).json<Page>().nextCursor;

    const res = await app.inject({ method: 'GET', url: `/studio/posts?sort=createdAt&limit=1&cursor=${String(cursor)}` });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ errors: { field: string }[] }>().errors.map((e) => e.field)).toEqual(['cursor']);
  });
});

describe('studio cursor length', () => {
  const tagSlug = 'a'.repeat(100);
  const q = 'b'.repeat(100);

  /** A post found by the 100-character tag and q, with this title. */
  async function insertFindable(title: string | null): Promise<void> {
    const id = await insertPost(title);
    const db = testDatabase();
    await db.updateTable('posts').set({ body: q }).where('id', '=', id).execute();
    await db.insertInto('tags').values({ slug: tagSlug, name: 'Long tag' }).onConflict((c) => c.doNothing()).execute();
    const tag = await db.selectFrom('tags').select('id').where('slug', '=', tagSlug).executeTakeFirstOrThrow();
    await db.insertInto('post_tags').values({ post_id: id, tag_id: tag.id }).execute();
  }

  it.each([
    ['200 emoji', '😀'.repeat(200)],
    ['200 U+0001 characters', '\u0001'.repeat(200)],
  ])('accepts the cursor of a page that ends with a title of %s', async (_name, title) => {
    await insertFindable(title);
    await insertFindable(null);
    const app = setup();
    const url = `/studio/posts?status=draft&tag=${tagSlug}&q=${q}&sort=title&order=desc&limit=1`;
    const first = (await app.inject({ method: 'GET', url })).json<Page>();
    expect(first.items.map((item) => item.title)).toEqual([title]);

    const next = await app.inject({ method: 'GET', url: `${url}&cursor=${String(first.nextCursor)}` });

    expect(next.statusCode, next.body).toBe(200);
    expect(next.json<Page>().items.map((item) => item.title)).toEqual([null]);
  });

  it('rejects a studio cursor of 2,049 characters', async () => {
    const res = await setup().inject({ method: 'GET', url: `/studio/posts?cursor=${'A'.repeat(2049)}` });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ errors: { field: string }[] }>().errors.map((e) => e.field)).toEqual(['cursor']);
  });

  it('keeps the public list cursor limit at 400 characters', async () => {
    const res = await setup().inject({ method: 'GET', url: `/posts?cursor=${'A'.repeat(401)}` });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ errors: { field: string }[] }>().errors.map((e) => e.field)).toEqual(['cursor']);
  });
});
