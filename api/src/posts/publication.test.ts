import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testStore } from '../testing/database.js';
import { createDraft, expectNotFound, isoTimestamp, readPost, unknownIds } from '../testing/post-helpers.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ store: testStore() });
}

describe('PUT /posts/{id}/publication', () => {
  it('publishes a draft: status, publishedAt and updatedAt are the time of the request, createdAt is unchanged', async () => {
    const app = setup();
    const draft = await createDraft(app);
    const before = Date.now() - 1;

    const res = await app.inject({ method: 'PUT', url: `/posts/${draft.id}/publication` });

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
    const first = await app.inject({ method: 'PUT', url: `/posts/${draft.id}/publication` });

    const second = await app.inject({ method: 'PUT', url: `/posts/${draft.id}/publication` });

    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
    expect(await readPost(app, draft.id)).toEqual(first.json());
  });

  it.each(unknownIds)('returns 404 for the id %s', async (id) => {
    const app = setup();
    await createDraft(app);

    const res = await app.inject({ method: 'PUT', url: `/posts/${id}/publication` });

    expectNotFound(res);
  });
});
