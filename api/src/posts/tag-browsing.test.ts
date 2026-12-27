import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testStore } from '../testing/database.js';
import { createDraft } from '../testing/post-helpers.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ store: testStore() });
}

/** A post with these tags, published or left as a draft. */
async function post(app: ReturnType<typeof setup>, slug: string, tags: string[], publish: boolean) {
  const draft = await createDraft(app, slug);
  await app.inject({ method: 'PUT', url: `/posts/${draft.id}/tags`, payload: { tags } });
  if (publish) await app.inject({ method: 'PUT', url: `/posts/${draft.id}/publication` });
  return draft.id;
}

describe('GET /tags', () => {
  it('lists tags with the number of published posts, sorted by lowercase name', async () => {
    const app = setup();
    await post(app, 'one', ['Banana', 'apple'], true);
    await post(app, 'two', ['Banana'], true);
    await post(app, 'three', ['Banana', 'cherry'], false);

    const res = await app.inject({ method: 'GET', url: '/tags' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual({
      items: [
        { slug: 'apple', name: 'apple', postCount: 1 },
        { slug: 'banana', name: 'Banana', postCount: 2 },
      ],
    });
  });

  it('does not list a tag that only drafts carry, or one that no post carries', async () => {
    const app = setup();
    await post(app, 'draft', ['draft-only'], false);
    await post(app, 'published', ['kept'], true);
    await post(app, 'cleared', ['orphan'], true);
    const cleared = await app.inject({ method: 'GET', url: '/posts' });
    const clearedId = cleared.json<{ items: { id: string; slug: string }[] }>().items.find((item) => item.slug === 'cleared')?.id;
    await app.inject({ method: 'PUT', url: `/posts/${String(clearedId)}/tags`, payload: { tags: [] } });

    const res = await app.inject({ method: 'GET', url: '/tags' });

    expect(res.json<{ items: { slug: string }[] }>().items.map((tag) => tag.slug)).toEqual(['kept']);
  });

  it('is an empty list when no published post has a tag', async () => {
    const app = setup();
    await post(app, 'draft', ['draft-only'], false);

    const res = await app.inject({ method: 'GET', url: '/tags' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [] });
  });

  it('drops a tag once its last published post is unpublished', async () => {
    const app = setup();
    const id = await post(app, 'only', ['solo'], true);
    await app.inject({ method: 'DELETE', url: `/posts/${id}/publication` });

    const res = await app.inject({ method: 'GET', url: '/tags' });

    expect(res.json()).toEqual({ items: [] });
  });

  it('the store returns postCount as a number, which the response schema alone would hide', async () => {
    const app = setup();
    await post(app, 'one', ['apple'], true);

    expect(await testStore().listPublicTags()).toEqual([{ slug: 'apple', name: 'apple', postCount: 1 }]);
  });
});
