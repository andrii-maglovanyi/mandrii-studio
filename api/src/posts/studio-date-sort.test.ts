import type { LightMyRequestResponse } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase } from '../testing/database.js';
import { encodeCursor } from './cursor.js';
import { createPostgresPostStore } from './postgres-store.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ auth: testAuth(),  store: createPostgresPostStore(testDatabase()) });
}

let inserted = 0;

interface Dates {
  status: 'draft' | 'published';
  /** A draft that was published and then unpublished keeps its publishedAt. */
  publishedAt?: string;
  updatedAt: string;
}

/** Inserts a post with these dates, created before all of them, and returns its title. */
async function insertPost(title: string, dates: Dates): Promise<string> {
  inserted += 1;
  await testDatabase()
    .insertInto('posts')
    .values({
      slug: `post-${String(inserted)}`,
      title,
      status: dates.status,
      published_at: dates.publishedAt ?? null,
      updated_at: dates.updatedAt,
      created_at: '2026-01-01T00:00:00Z',
    })
    .execute();
  return title;
}

interface Page {
  items: { id: string; title: string | null }[];
  nextCursor: string | null;
}

async function titlesFor(query: string): Promise<(string | null)[]> {
  const res: LightMyRequestResponse = await setup().inject({ method: 'GET', url: `/studio/posts?${query}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<Page>().items.map((item) => item.title);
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
    expect(pages.length).toBeLessThan(20);
  }
  return pages;
}

/** Draft A updated 3 Jan; B published 2 Jan, edited 4 Jan; draft C updated 1 Jan. */
async function insertMixed() {
  await insertPost('C', { status: 'draft', updatedAt: '2027-01-01T10:00:00Z' });
  await insertPost('B', { status: 'published', publishedAt: '2027-01-02T10:00:00Z', updatedAt: '2027-01-04T10:00:00Z' });
  await insertPost('A', { status: 'draft', updatedAt: '2027-01-03T10:00:00Z' });
}

describe('GET /studio/posts?sort=date', () => {
  it('lists drafts by their update and published posts by their publication, newest first, mixed', async () => {
    await insertMixed();

    expect(await titlesFor('sort=date')).toEqual(['A', 'B', 'C']);
  });

  it('lists them oldest first with order=asc', async () => {
    await insertMixed();

    expect(await titlesFor('sort=date&order=asc')).toEqual(['C', 'B', 'A']);
  });

  it('sorts a draft that was published and then unpublished by its update, not its old publication', async () => {
    // D: published 1 Jan, unpublished (so updated) 5 Jan. E: published 3 Jan.
    await insertPost('E', { status: 'published', publishedAt: '2027-01-03T10:00:00Z', updatedAt: '2027-01-03T10:00:00Z' });
    await insertPost('D', { status: 'draft', publishedAt: '2027-01-01T10:00:00Z', updatedAt: '2027-01-05T10:00:00Z' });

    expect(await titlesFor('sort=date')).toEqual(['D', 'E']);
  });

  it.each(['desc', 'asc'])('pages through posts with the same date, each once (%s)', async (order) => {
    const time = '2027-01-02T10:00:00.123456Z';
    await insertPost('X', { status: 'draft', updatedAt: time });
    await insertPost('Y', { status: 'published', publishedAt: time, updatedAt: '2027-01-09T10:00:00Z' });
    await insertPost('Z', { status: 'draft', updatedAt: time });

    const pages = await walkTitles(`/studio/posts?sort=date&order=${order}&limit=1`);

    expect(pages).toHaveLength(3);
    expect(new Set(pages.flat())).toEqual(new Set(['X', 'Y', 'Z']));
  });

  it('starts the next page after a deleted last item with the post that followed it', async () => {
    await insertMixed();
    const app = setup();
    const first = (await app.inject({ method: 'GET', url: '/studio/posts?sort=date&limit=2' })).json<Page>();
    expect(first.items.map((item) => item.title)).toEqual(['A', 'B']);
    const last = first.items.at(-1);
    if (last === undefined || first.nextCursor === null) throw new Error('expected a full first page');
    await testDatabase().deleteFrom('posts').where('id', '=', last.id).execute();

    expect(await titlesFor(`sort=date&limit=2&cursor=${first.nextCursor}`)).toEqual(['C']);
  });
});

describe('GET /studio/posts default sort', () => {
  it('is the studio date, newest first, when no sort is given', async () => {
    await insertMixed();

    expect(await titlesFor('limit=20')).toEqual(['A', 'B', 'C']);
  });

  it('rejects a cursor issued for sort=updatedAt when sent without sort', async () => {
    await insertMixed();
    const app = setup();
    const page = (await app.inject({ method: 'GET', url: '/studio/posts?sort=updatedAt&limit=1' })).json<Page>();
    if (page.nextCursor === null) throw new Error('expected a next page');

    const res = await app.inject({ method: 'GET', url: `/studio/posts?limit=1&cursor=${page.nextCursor}` });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ errors: [{ field: 'cursor' }] });
  });

  it('accepts a hand-made date-sort cursor holding a real time (the control for the next cases)', async () => {
    await insertMixed();
    const cursor = encodeCursor('studio:::date:desc', { value: '2027-01-02T10:00:00.000000Z', id: '00000000-0000-4000-8000-000000000000' });

    expect(await titlesFor(`sort=date&cursor=${cursor}`)).toEqual(['C']);
  });

  it.each([
    ['null', null],
    ['not a time', 'yesterday'],
  ])('rejects a date-sort cursor whose time is %s', async (_, value) => {
    await insertMixed();
    const cursor = encodeCursor('studio:::date:desc', { value, id: '00000000-0000-4000-8000-000000000000' });

    const res = await setup().inject({ method: 'GET', url: `/studio/posts?sort=date&cursor=${cursor}` });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ errors: [{ field: 'cursor' }] });
  });
});
