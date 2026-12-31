import type { LightMyRequestResponse } from 'fastify';
import { CompiledQuery } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { loggedTestDatabase, resetDatabase, testDatabase } from '../testing/database.js';
import { createPostgresPostStore } from './postgres-store.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ auth: testAuth(),  store: createPostgresPostStore(testDatabase()) });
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

/** Gives the post the tag with this slug, creating the tag when needed. */
async function tag(id: string, slug: string): Promise<void> {
  const db = testDatabase();
  await db.insertInto('tags').values({ slug, name: slug }).onConflict((c) => c.doNothing()).execute();
  const row = await db.selectFrom('tags').select('id').where('slug', '=', slug).executeTakeFirstOrThrow();
  await db.insertInto('post_tags').values({ post_id: id, tag_id: row.id }).execute();
}

async function counts(app: ReturnType<typeof setup>, query: string): Promise<LightMyRequestResponse> {
  return app.inject({ method: 'GET', url: `/studio/posts/counts?${query}` });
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

describe('post counts for a search and a tag', () => {
  /** The scenario's four posts: two with "sea" and the tag, one with "sea" only, one with neither. */
  async function insertScenario(): Promise<void> {
    const draft = await insertPost({ title: 'sea', body: 'Travel.' });
    const published = await insertPost({ title: 'sea', body: 'Travel.', published: true });
    await tag(draft, 'travel');
    await tag(published, 'travel');
    await insertPost({ body: 'The sea again.', published: true });
    await insertPost({ title: 'Hills' });
  }

  it('count only the posts that match q and tag', async () => {
    await insertScenario();
    const app = setup();

    expect((await counts(app, 'q=sea')).json()).toEqual({ draft: 1, published: 2 });
    expect((await counts(app, 'q=sea&tag=travel')).json()).toEqual({ draft: 1, published: 1 });
  });

  it('agree with the list for the same search', async () => {
    await insertScenario();
    const app = setup();

    /** Walks the list one post per page and counts the posts it shows. */
    const listed = async (status: string) => {
      let seen = 0;
      let cursor: string | null = null;
      do {
        const after: string = cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`;
        const page = (await app.inject({ method: 'GET', url: `/studio/posts?q=sea&status=${status}&limit=1${after}` })).json<{
          items: unknown[];
          nextCursor: string | null;
        }>();
        seen += page.items.length;
        cursor = page.nextCursor;
      } while (cursor !== null);
      return seen;
    };

    expect((await counts(app, 'q=sea')).json()).toEqual({ draft: await listed('draft'), published: await listed('published') });
    expect(await listed('published')).toBe(2);
  });

  it('build the searched document once per post', async () => {
    await insertPost({ title: 'sea', body: 'A long trip.' });
    const logged = loggedTestDatabase();
    try {
      const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(logged.db) });
      expect((await counts(app, 'q=sea%20trip%20calm')).statusCode).toBe(200);
      const last = logged.queries.at(-1);
      if (!last) throw new Error('no query was logged');
      const explained = await logged.db.executeQuery<{ 'QUERY PLAN': string }>(
        CompiledQuery.raw(`EXPLAIN (VERBOSE, COSTS OFF) ${last.sql}`, [...last.parameters]),
      );
      const plan = explained.rows.map((row) => row['QUERY PLAN']).join('\n');
      // As in studio-search.test.ts: the document's expression starts `COALESCE(posts.title`.
      expect(plan.match(/COALESCE\(posts\.title/g)).toHaveLength(1);
    } finally {
      await logged.destroy();
    }
  });
});

describe('post counts parameters', () => {
  function fieldsOf(res: LightMyRequestResponse) {
    expect(res.statusCode, res.body).toBe(400);
    return res.json<{ errors?: { field: string; message: string }[] }>().errors;
  }

  const slugMessage = 'must be lowercase letters a-z, digits and single hyphens, not starting or ending with a hyphen';
  const qMessage = 'must be 1 to 100 characters with a visible character and no NUL (U+0000) character';

  it.each([
    ['tag=Not%20A%20Slug', 'tag', slugMessage],
    ['q=', 'q', qMessage],
    ['q=sea&q=trip', 'q', qMessage],
    ['tag=go&tag=rust', 'tag', slugMessage],
  ])('reject %s with the list message', async (query, field, message) => {
    expect(fieldsOf(await counts(setup(), query))).toEqual([{ field, message }]);
  });

  it.each(['status=draft', 'limit=5'])('reject %s, a parameter they do not take', async (query) => {
    expect(fieldsOf(await counts(setup(), query))?.map((e) => e.field)).toEqual([query.split('=')[0]]);
  });
});
