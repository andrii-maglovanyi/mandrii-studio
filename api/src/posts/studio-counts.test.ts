import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase } from '../testing/database.js';
import { createPostgresPostStore } from './postgres-store.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ store: createPostgresPostStore(testDatabase()) });
}

let inserted = 0;

/** Inserts a post with this title and body, a draft unless `published`, and returns its id. */
async function insertPost(options: { title?: string | null; body?: string; published?: boolean } = {}): Promise<string> {
  inserted += 1;
  const row = await testDatabase()
    .insertInto('posts')
    .values({
      slug: `post-${String(inserted)}`,
      title: options.title ?? null,
      body: options.body ?? '',
      ...(options.published === true && { status: 'published', published_at: new Date(Date.UTC(2026, 0, 1)) }),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

describe('post counts per status', () => {
  it('counts every post by status', async () => {
    for (let i = 0; i < 3; i++) await insertPost();
    for (let i = 0; i < 2; i++) await insertPost({ published: true });

    const res = await setup().inject({ method: 'GET', url: '/studio/posts/counts' });

    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ draft: 3, published: 2 });
  });

  it('gives zeros when there are no posts', async () => {
    const res = await setup().inject({ method: 'GET', url: '/studio/posts/counts' });

    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ draft: 0, published: 0 });
  });

  it('counts an unpublished post as a draft', async () => {
    const app = setup();
    const id = await insertPost({ published: true });
    expect((await app.inject({ method: 'DELETE', url: `/studio/posts/${id}/publication` })).statusCode).toBe(204);

    const res = await app.inject({ method: 'GET', url: '/studio/posts/counts' });

    expect(res.json()).toEqual({ draft: 1, published: 0 });
  });
});
