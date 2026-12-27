import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import { createDraft, expectNotFound, readPost, unknownIds } from '../testing/post-helpers.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ store: testStore() });
}

async function putTags(app: ReturnType<typeof setup>, id: string, payload: unknown) {
  return app.inject({ method: 'PUT', url: `/posts/${id}/tags`, payload: payload as object });
}

async function tagSlugs(): Promise<string[]> {
  const rows = await testDatabase().selectFrom('tags').select('slug').orderBy('slug').execute();
  return rows.map((row) => row.slug);
}

interface ProblemBody {
  status: number;
  errors?: { field: string; message: string }[];
}

function expectBadRequest(res: Awaited<ReturnType<typeof putTags>>, fields: string[]) {
  expect(res.statusCode).toBe(400);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  const problem = res.json<ProblemBody>();
  expect(problem.errors?.map((error) => error.field).toSorted((a, b) => a.localeCompare(b))).toEqual(
    fields.toSorted((a, b) => a.localeCompare(b)),
  );
}

describe('PUT /posts/{id}/tags', () => {
  it('sets the tags, sorted by name, creates them and moves updatedAt', async () => {
    const app = setup();
    const draft = await createDraft(app);
    await sql`UPDATE posts SET updated_at = '2026-01-02T00:00:00Z' WHERE id = ${draft.id}`.execute(testDatabase());

    const res = await putTags(app, draft.id, { tags: ['Machine Learning', 'Go'] });

    expect(res.statusCode).toBe(200);
    const post = res.json<Awaited<ReturnType<typeof readPost>>>();
    expect(post.tags).toEqual([
      { slug: 'go', name: 'Go' },
      { slug: 'machine-learning', name: 'Machine Learning' },
    ]);
    expect(Date.parse(post.updatedAt)).toBeGreaterThan(Date.parse('2026-01-02T00:00:00Z'));
    expect(await readPost(app, draft.id)).toEqual(post);
  });

  it('a new list replaces the old one, and a tag nothing uses any more still exists', async () => {
    const app = setup();
    const draft = await createDraft(app);
    await putTags(app, draft.id, { tags: ['a', 'b'] });

    const res = await putTags(app, draft.id, { tags: ['b', 'c'] });

    expect(res.json<{ tags: { slug: string }[] }>().tags.map((tag) => tag.slug)).toEqual(['b', 'c']);
    expect(await tagSlugs()).toEqual(['a', 'b', 'c']);
  });

  it('the empty list removes every tag', async () => {
    const app = setup();
    const draft = await createDraft(app);
    await putTags(app, draft.id, { tags: ['a'] });

    const res = await putTags(app, draft.id, { tags: [] });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ tags: [] });
    expect((await readPost(app, draft.id)).tags).toEqual([]);
  });

  it.each(unknownIds)('returns 404 for the id %s and creates no tag', async (id) => {
    const app = setup();
    await createDraft(app);

    const res = await putTags(app, id, { tags: ['Go'] });

    expectNotFound(res);
    expect(await tagSlugs()).toEqual([]);
  });
});

describe('PUT /posts/{id}/tags with an invalid body', () => {
  async function post(app: ReturnType<typeof setup>) {
    const draft = await createDraft(app);
    await putTags(app, draft.id, { tags: ['keep'] });
    return draft.id;
  }

  async function expectUnchanged(app: ReturnType<typeof setup>, id: string) {
    expect((await readPost(app, id)).tags).toEqual([{ slug: 'keep', name: 'keep' }]);
    expect(await tagSlugs()).toEqual(['keep']);
  }

  it.each([
    ['no tags member', {}, ['tags']],
    ['tags that is not an array', { tags: 'Go' }, ['tags']],
    ['more than 20 names', { tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }, ['tags']],
    ['a field other than tags', { tags: ['Go'], extra: 1 }, ['extra']],
    ['an item that is not a string', { tags: ['Go', 5] }, ['tags.1']],
    ['an item over 200 characters', { tags: ['Go', 'a'.repeat(201)] }, ['tags.1']],
    ['an item with NUL', { tags: ['a\u0000b'] }, ['tags.0']],
  ])('%s gives 400 naming the field and changes nothing', async (_case, payload, fields) => {
    const app = setup();
    const id = await post(app);

    const res = await putTags(app, id, payload);

    expectBadRequest(res, fields);
    await expectUnchanged(app, id);
  });

  it('explains the NUL rule in words, not as a regex', async () => {
    const app = setup();
    const id = await post(app);

    const res = await putTags(app, id, { tags: ['a\u0000b'] });

    expect(res.json<ProblemBody>().errors?.[0]?.message).toBe('must not contain the NUL (U+0000) character');
  });
});
