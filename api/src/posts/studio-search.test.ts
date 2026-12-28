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

/**
 * Inserts a post with this title and body, updated one minute after the
 * previous one inserted by this file, and returns its id.
 */
async function insertPost(title: string | null, body: string): Promise<string> {
  inserted += 1;
  const row = await testDatabase()
    .insertInto('posts')
    .values({ slug: `post-${String(inserted)}`, title, body, updated_at: new Date(Date.UTC(2026, 0, 1, 0, inserted)) })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

interface Page {
  items: { id: string }[];
  nextCursor: string | null;
}

async function search(app: ReturnType<typeof setup>, query: string): Promise<LightMyRequestResponse> {
  return app.inject({ method: 'GET', url: `/studio/posts?${query}` });
}

async function idsFor(app: ReturnType<typeof setup>, query: string): Promise<string[]> {
  const res = await search(app, query);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<Page>().items.map((item) => item.id);
}

const qMessage = 'must be 1 to 100 characters with a visible character and no NUL (U+0000) character';

function qError(res: LightMyRequestResponse) {
  expect(res.statusCode, res.body).toBe(400);
  return res.json<{ errors?: { field: string; message: string }[] }>().errors;
}

describe('studio list search', () => {
  it('finds a word in the title or the body', async () => {
    const a = await insertPost('Trip to the sea', 'We went.');
    const b = await insertPost('Holiday', 'The sea was calm.');
    await insertPost('Mountains', 'High and cold.');

    expect(await idsFor(setup(), 'q=sea')).toEqual([b, a]);
  });

  it('finds part of a word', async () => {
    const post = await insertPost('Київ', 'Гуляли містом.');
    await insertPost('Other', 'Nothing here.');

    expect(await idsFor(setup(), `q=${encodeURIComponent('міст')}`)).toEqual([post]);
  });

  it('finds an untitled post by its body', async () => {
    const post = await insertPost(null, 'Went to the sea.');

    expect(await idsFor(setup(), 'q=sea')).toEqual([post]);
  });

  it('answers 200 with an empty page when nothing matches', async () => {
    await insertPost('Trip to the sea', 'We went.');

    const res = await search(setup(), 'q=rust');

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [], nextCursor: null });
  });
});

describe('studio search value', () => {
  it('accepts 100 characters', async () => {
    const res = await search(setup(), `q=${encodeURIComponent('ї'.repeat(100))}`);

    expect(res.statusCode, res.body).toBe(200);
  });

  it.each([
    ['empty', 'q='],
    ['blank', 'q=%20%20'],
    ['101 characters', `q=${encodeURIComponent('ї'.repeat(101))}`],
    ['with NUL', 'q=a%00b'],
    ['sent twice', 'q=sea&q=trip'],
  ])('rejects a q that is %s, naming q', async (_case, query) => {
    expect(qError(await search(setup(), query))).toEqual([{ field: 'q', message: qMessage }]);
  });
});
