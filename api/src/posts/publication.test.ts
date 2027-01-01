import type { LightMyRequestResponse } from 'fastify';
import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, separateTestDatabase, testDatabase, testStore } from '../testing/database.js';
import { backendPid, waitUntilBlocked } from '../testing/wait-until-blocked.js';
import { createDraft, createUntitledDraft, expectNotFound, isoTimestamp, readPost, unknownIds } from '../testing/post-helpers.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ auth: testAuth(),  store: testStore() });
}

describe('publication of a post without a title', () => {
  it('keeps the title null when the post is published and unpublished', async () => {
    const app = setup();
    const draft = await createUntitledDraft(app);

    const published = await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });
    const unpublished = await app.inject({ method: 'DELETE', url: `/studio/posts/${draft.id}/publication` });

    expect(published.statusCode).toBe(200);
    expect(published.json()).toMatchObject({ status: 'published', title: null });
    expect(unpublished.statusCode).toBe(204);
    expect(await readPost(app, draft.id)).toMatchObject({ status: 'draft', title: null });
  });
});

describe('PUT /studio/posts/{id}/publication', () => {
  it('publishes a draft: status, publishedAt and updatedAt are the time of the request, createdAt is unchanged', async () => {
    const app = setup();
    const draft = await createDraft(app);
    const before = Date.now() - 1;

    const res = await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });

    expect(res.statusCode).toBe(200);
    const post = res.json<Awaited<ReturnType<typeof readPost>>>();
    expect(post).toMatchObject({ id: draft.id, status: 'published', createdAt: draft.createdAt });
    expect(post.publishedAt).toMatch(isoTimestamp);
    expect(Date.parse(post.publishedAt ?? '')).toBeGreaterThanOrEqual(before);
    expect(post.updatedAt).toBe(post.publishedAt);
    expect(await readPost(app, draft.id)).toEqual(post);
  });

  it('publishing a published post changes nothing', async () => {
    const app = setup();
    const draft = await createDraft(app);
    const first = await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });

    const second = await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });

    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect(await readPost(app, draft.id)).toEqual(first.json());
  });

  it.each(unknownIds)('returns 404 for the id %s', async (id) => {
    const app = setup();
    await createDraft(app);

    const res = await app.inject({ method: 'PUT', url: `/studio/posts/${id}/publication` });

    expectNotFound(res);
  });
});

describe('DELETE /studio/posts/{id}/publication', () => {
  /** Publishes through the API, then backdates the times so a new now() can't equal them. */
  async function publishedLongAgo(app: ReturnType<typeof setup>) {
    const draft = await createDraft(app);
    await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });
    await sql`UPDATE posts SET published_at = '2026-01-01T00:00:00Z', updated_at = '2026-01-02T00:00:00Z'
              WHERE id = ${draft.id}`.execute(testDatabase());
    return draft.id;
  }

  it('turns a published post back into a draft, keeps publishedAt and moves updatedAt', async () => {
    const app = setup();
    const id = await publishedLongAgo(app);

    const res = await app.inject({ method: 'DELETE', url: `/studio/posts/${id}/publication` });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    const post = await readPost(app, id);
    expect(post).toMatchObject({ status: 'draft', publishedAt: '2026-01-01T00:00:00.000Z' });
    expect(Date.parse(post.updatedAt)).toBeGreaterThan(Date.parse('2026-01-02T00:00:00Z'));
  });

  it('unpublishing a draft returns 204 and changes nothing', async () => {
    const app = setup();
    const draft = await createDraft(app);

    const res = await app.inject({ method: 'DELETE', url: `/studio/posts/${draft.id}/publication` });

    expect(res.statusCode).toBe(204);
    expect(await readPost(app, draft.id)).toEqual(draft);
  });

  it('a republished post keeps the time of its first publication', async () => {
    const app = setup();
    const id = await publishedLongAgo(app);
    await app.inject({ method: 'DELETE', url: `/studio/posts/${id}/publication` });

    const res = await app.inject({ method: 'PUT', url: `/studio/posts/${id}/publication` });

    expect(res.json()).toMatchObject({ status: 'published', publishedAt: '2026-01-01T00:00:00.000Z' });
  });

  it.each(unknownIds)('returns 404 for the id %s', async (id) => {
    const app = setup();
    await createDraft(app);

    const res = await app.inject({ method: 'DELETE', url: `/studio/posts/${id}/publication` });

    expectNotFound(res);
  });
});

describe('publication while another transaction holds the post', () => {
  it('a PUT waits, then finds the post already published and leaves it as the other transaction made it', async () => {
    const app = setup();
    const draft = await createDraft(app);
    const holder = separateTestDatabase({ applicationName: 'test-holder' });
    try {
      let put: Promise<LightMyRequestResponse> | undefined;
      await holder.transaction().execute(async (trx) => {
        await sql`UPDATE posts SET status = 'published', published_at = '2026-01-01T00:00:00Z',
                    updated_at = '2026-01-02T00:00:00Z' WHERE id = ${draft.id}`.execute(trx);
        put = app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });
        await waitUntilBlocked(testDatabase(), await backendPid(trx));
      });

      const res = await put;

      expect(res?.statusCode).toBe(200);
      expect(res?.json()).toMatchObject({
        status: 'published',
        publishedAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      });
    } finally {
      await holder.destroy();
    }
  });
});

describe('the slug of a published post is frozen', () => {
  async function published(app: ReturnType<typeof setup>, slug = 'first-slug') {
    const draft = await createDraft(app, slug);
    const res = await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });
    return res.json<Awaited<ReturnType<typeof readPost>>>();
  }

  it('a different slug returns 409 problem+json and changes nothing', async () => {
    const app = setup();
    const post = await published(app);

    const res = await app.inject({ method: 'PATCH', url: `/studio/posts/${post.id}`, payload: { slug: 'new-slug', title: 'New' } });

    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ title: 'Conflict', status: 409 });
    expect(await readPost(app, post.id)).toEqual(post);
  });

  it("the post's own slug is accepted", async () => {
    const app = setup();
    const post = await published(app);

    const res = await app.inject({ method: 'PATCH', url: `/studio/posts/${post.id}`, payload: { slug: post.slug } });

    expect(res.statusCode).toBe(200);
  });

  it('other fields of a published post can change, and slug and publishedAt stay', async () => {
    const app = setup();
    const post = await published(app);

    const res = await app.inject({ method: 'PATCH', url: `/studio/posts/${post.id}`, payload: { title: 'New title' } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: 'New title', slug: post.slug, publishedAt: post.publishedAt });
  });

  it('once unpublished, the slug can change again', async () => {
    const app = setup();
    const post = await published(app);
    await app.inject({ method: 'DELETE', url: `/studio/posts/${post.id}/publication` });

    const res = await app.inject({ method: 'PATCH', url: `/studio/posts/${post.id}`, payload: { slug: 'new-slug' } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ slug: 'new-slug' });
  });

  it('a PATCH that waits for a publication in progress sees the post published and returns 409', async () => {
    const app = setup();
    const draft = await createDraft(app, 'first-slug');
    const holder = separateTestDatabase({ applicationName: 'test-holder' });
    try {
      let patch: Promise<LightMyRequestResponse> | undefined;
      await holder.transaction().execute(async (trx) => {
        await sql`UPDATE posts SET status = 'published', published_at = now() WHERE id = ${draft.id}`.execute(trx);
        patch = app.inject({ method: 'PATCH', url: `/studio/posts/${draft.id}`, payload: { slug: 'new-slug' } });
        await waitUntilBlocked(testDatabase(), await backendPid(trx));
      });

      const res = await patch;

      expect(res?.statusCode).toBe(409);
      expect(await readPost(app, draft.id)).toMatchObject({ slug: 'first-slug', status: 'published' });
    } finally {
      await holder.destroy();
    }
  });
});

describe('publish and unpublish at the same time', () => {
  it('an unpublish that waits for a publication in progress runs after it: both succeed and the post ends a draft', async () => {
    const app = setup();
    const draft = await createDraft(app);
    const holder = separateTestDatabase({ applicationName: 'test-holder' });
    try {
      let unpublish: Promise<LightMyRequestResponse> | undefined;
      await holder.transaction().execute(async (trx) => {
        // The publication: holds the post and has published it, not yet committed.
        await sql`SELECT 1 FROM posts WHERE id = ${draft.id} FOR UPDATE`.execute(trx);
        await sql`UPDATE posts SET status = 'published', published_at = statement_timestamp() WHERE id = ${draft.id}`.execute(trx);
        unpublish = app.inject({ method: 'DELETE', url: `/studio/posts/${draft.id}/publication` });
        await waitUntilBlocked(testDatabase(), await backendPid(trx));
      });

      const res = await unpublish;

      expect(res?.statusCode).toBe(204);
      const post = await readPost(app, draft.id);
      expect(post.status).toBe('draft');
      expect(post.publishedAt).not.toBeNull();
    } finally {
      await holder.destroy();
    }
  });
});
