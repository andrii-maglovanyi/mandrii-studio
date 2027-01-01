import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import { createDraft, expectNotFound } from '../testing/post-helpers.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ auth: testAuth(),  store: testStore() });
}

/** A post with these tags, published or left as a draft. */
async function post(app: ReturnType<typeof setup>, slug: string, tags: string[], publish: boolean) {
  const draft = await createDraft(app, slug);
  await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/tags`, payload: { tags } });
  if (publish) await app.inject({ method: 'PUT', url: `/studio/posts/${draft.id}/publication` });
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
    const cleared = await app.inject({ method: 'GET', url: '/studio/posts' });
    const clearedId = cleared.json<{ items: { id: string; slug: string }[] }>().items.find((item) => item.slug === 'cleared')?.id;
    await app.inject({ method: 'PUT', url: `/studio/posts/${String(clearedId)}/tags`, payload: { tags: [] } });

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
    await app.inject({ method: 'DELETE', url: `/studio/posts/${id}/publication` });

    const res = await app.inject({ method: 'GET', url: '/tags' });

    expect(res.json()).toEqual({ items: [] });
  });

  it('the store returns postCount as a number, which the response schema alone would hide', async () => {
    const app = setup();
    await post(app, 'one', ['apple'], true);

    expect(await testStore().listPublicTags()).toEqual([{ slug: 'apple', name: 'apple', postCount: 1 }]);
  });
});

describe('GET /tags/{slug}/posts', () => {
  async function publishedAt(id: string, time: string) {
    await sql`UPDATE posts SET published_at = ${time} WHERE id = ${id}`.execute(testDatabase());
  }

  it('gives a post without a title title null', async () => {
    const app = setup();
    const id = await post(app, 'sea-walk', ['Go'], true);
    await sql`UPDATE posts SET title = NULL WHERE id = ${id}`.execute(testDatabase());

    const res = await app.inject({ method: 'GET', url: '/tags/go/posts' });

    expect(res.json()).toMatchObject({ items: [{ slug: 'sea-walk', title: null }] });
  });

  it('lists the published posts of a tag, newest first, with exactly slug, title, publishedAt and tags', async () => {
    const app = setup();
    const older = await post(app, 'older', ['Go'], true);
    const newer = await post(app, 'newer', ['Go', 'Rust'], true);
    await post(app, 'draft', ['Go'], false);
    await post(app, 'other', ['Rust'], true);
    await publishedAt(older, '2026-01-01T00:00:00Z');
    await publishedAt(newer, '2026-01-05T00:00:00Z');

    const res = await app.inject({ method: 'GET', url: '/tags/go/posts' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual({
      items: [
        {
          slug: 'newer',
          title: 'Post newer',
          publishedAt: '2026-01-05T00:00:00.000Z',
          tags: [
            { slug: 'go', name: 'Go' },
            { slug: 'rust', name: 'Rust' },
          ],
        },
        {
          slug: 'older',
          title: 'Post older',
          publishedAt: '2026-01-01T00:00:00.000Z',
          tags: [{ slug: 'go', name: 'Go' }],
        },
      ],
      nextCursor: null,
    });
  });

  it('posts published in the same instant keep a stable order, newest id first', async () => {
    const app = setup();
    const first = await post(app, 'first', ['Go'], true);
    const second = await post(app, 'second', ['Go'], true);
    await publishedAt(first, '2026-01-01T00:00:00Z');
    await publishedAt(second, '2026-01-01T00:00:00Z');

    const res = await app.inject({ method: 'GET', url: '/tags/go/posts' });

    // Ids are time-ordered, so the later post has the larger id.
    expect(res.json<{ items: { slug: string }[] }>().items.map((item) => item.slug)).toEqual(['second', 'first']);
  });

  it('an unknown tag and a tag only drafts carry get the same 404, which says nothing about drafts', async () => {
    const app = setup();
    await post(app, 'draft', ['Secret'], false);

    const unknown = await app.inject({ method: 'GET', url: '/tags/nothing/posts' });
    const draftOnly = await app.inject({ method: 'GET', url: '/tags/secret/posts' });

    expectNotFound(unknown);
    expectNotFound(draftOnly);
    expect(unknown.json()).toMatchObject({ detail: 'No published posts have the tag "nothing".' });
    expect(draftOnly.json()).toMatchObject({ detail: 'No published posts have the tag "secret".' });
  });

  it.each(['Not%20A%20Slug', '%00', '-bad-', 'UPPER'])('a slug that can not be a tag slug (%s) gets a 404, not a database error', async (slug) => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: `/tags/${slug}/posts` });

    expectNotFound(res);
  });

  it('a slug over 100 characters gets 414 problem+json', async () => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: `/tags/${'a'.repeat(101)}/posts` });

    expect(res.statusCode).toBe(414);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  });
});

interface Page {
  items: { slug: string }[];
  nextCursor: string | null;
}

describe('GET /tags/{slug}/posts pages', () => {
  /** Three published posts tagged "go", t1 the oldest. */
  async function threeTagged(app: ReturnType<typeof setup>): Promise<string[]> {
    const ids: string[] = [];
    for (const n of [1, 2, 3]) {
      const id = await post(app, `t${String(n)}`, ['Go'], true);
      const at = `2026-01-0${String(n)}T00:00:00Z`;
      await sql`UPDATE posts SET published_at = ${at} WHERE id = ${id}`.execute(testDatabase());
      ids.push(id);
    }
    return ids;
  }

  async function getPage(app: ReturnType<typeof setup>, url: string): Promise<Page> {
    const res = await app.inject({ method: 'GET', url });
    expect(res.statusCode).toBe(200);
    return res.json<Page>();
  }

  it('pages through the posts of a tag', async () => {
    const app = setup();
    await threeTagged(app);

    const first = await getPage(app, '/tags/go/posts?limit=2');
    const second = await getPage(app, `/tags/go/posts?limit=2&cursor=${String(first.nextCursor)}`);

    expect(first.items.map((item) => item.slug)).toEqual(['t3', 't2']);
    expect(first.nextCursor).toEqual(expect.any(String));
    expect(second).toEqual({ items: [expect.objectContaining({ slug: 't1' })], nextCursor: null });
  });

  it('a cursor whose following posts were unpublished gives an empty page, not a 404', async () => {
    const app = setup();
    const [oldest, middle] = await threeTagged(app);
    const first = await getPage(app, '/tags/go/posts?limit=1');
    for (const id of [oldest, middle]) await app.inject({ method: 'DELETE', url: `/studio/posts/${String(id)}/publication` });

    const res = await app.inject({ method: 'GET', url: `/tags/go/posts?limit=1&cursor=${String(first.nextCursor)}` });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [], nextCursor: null });
  });

  it('without a cursor, a tag with no published post is still a 404', async () => {
    const app = setup();
    await post(app, 'draft', ['Go'], false);

    expectNotFound(await app.inject({ method: 'GET', url: '/tags/go/posts?limit=5' }));
  });

  it.each(['%00', 'Not%20A%20Slug'])('a malformed slug (%s) is a 404 even with a well-formed cursor', async (slug) => {
    const app = setup();
    await threeTagged(app);
    const { nextCursor } = await getPage(app, '/tags/go/posts?limit=1');

    expectNotFound(await app.inject({ method: 'GET', url: `/tags/${slug}/posts?cursor=${String(nextCursor)}` }));
  });

  it('a cursor from GET /posts or from another tag gets 400 naming cursor', async () => {
    const app = setup();
    await threeTagged(app);
    await post(app, 'rusty', ['Rust'], true);
    await post(app, 'rustier', ['Rust'], true);
    const fromPosts = (await getPage(app, '/posts?limit=1')).nextCursor;
    const fromRust = (await getPage(app, '/tags/rust/posts?limit=1')).nextCursor;

    for (const cursor of [fromPosts, fromRust]) {
      const res = await app.inject({ method: 'GET', url: `/tags/go/posts?cursor=${String(cursor)}` });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ errors: [{ field: 'cursor', message: 'must be a cursor returned as nextCursor' }] });
    }
  });

  it('the store finds nothing for a NUL slug instead of failing in Postgres', async () => {
    expect(await testStore().listPublishedPostsWithTag('go\u0000', { limit: 5 })).toEqual({ items: [], next: null });
  });

  it('a malformed slug with an invalid limit gets 400 for the limit: the query is checked first', async () => {
    const app = setup();

    const res = await app.inject({ method: 'GET', url: '/tags/%00/posts?limit=0' });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ errors: [{ field: 'limit' }] });
  });

  it('limit=0 gets 400 naming limit', async () => {
    const app = setup();
    await threeTagged(app);

    const res = await app.inject({ method: 'GET', url: '/tags/go/posts?limit=0' });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ errors: [{ field: 'limit', message: 'must be a whole number from 1 to 100' }] });
  });
});

describe('public routes never show a draft', () => {
  it('no public response holds the slug, title or tag of a draft', async () => {
    const app = setup();
    await post(app, 'visible-post', ['shared'], true);
    await post(app, 'secret-draft', ['shared', 'draft-only-tag'], false);
    const unpublished = await post(app, 'was-public', ['shared', 'old-tag'], true);
    await app.inject({ method: 'DELETE', url: `/studio/posts/${unpublished}/publication` });

    const responses = [
      await app.inject({ method: 'GET', url: '/tags' }),
      await app.inject({ method: 'GET', url: '/tags/shared/posts' }),
      await app.inject({ method: 'GET', url: '/tags/draft-only-tag/posts' }),
      await app.inject({ method: 'GET', url: '/tags/old-tag/posts' }),
      await app.inject({ method: 'GET', url: '/posts' }),
    ];

    expect(responses.map((res) => res.statusCode)).toEqual([200, 200, 404, 404, 200]);
    for (const res of responses) {
      expect(res.body).not.toContain('secret-draft');
      expect(res.body).not.toContain('Post secret-draft');
      expect(res.body).not.toContain('was-public');
    }
    // The visible post and its shared tag are there, so the checks above are not vacuous.
    expect(responses[1]?.body).toContain('visible-post');
    expect(responses[4]?.body).toContain('visible-post');
    // Reading a draft by slug: the 404 repeats the slug the client sent, and nothing of the post.
    for (const slug of ['secret-draft', 'was-public']) {
      const res = await app.inject({ method: 'GET', url: `/posts/${slug}` });
      expectNotFound(res);
      expect(res.body).not.toContain(`Post ${slug}`);
      expect(res.body).not.toContain('draft-only-tag');
      expect(res.body).not.toContain('old-tag');
    }
    expect(responses[0]?.json()).toEqual({ items: [{ slug: 'shared', name: 'shared', postCount: 1 }] });
  });
});
