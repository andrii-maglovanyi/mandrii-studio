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
