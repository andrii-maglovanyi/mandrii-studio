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
