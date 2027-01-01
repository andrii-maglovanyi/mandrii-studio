import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import { createDraft, createUntitledDraft, expectNotFound, readPost, unknownIds } from '../testing/post-helpers.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);

function setup() {
  return buildApp({ auth: testAuth(),  store: testStore() });
}

async function putTags(app: ReturnType<typeof setup>, id: string, payload: unknown) {
  return app.inject({ method: 'PUT', url: `/studio/posts/${id}/tags`, payload: payload as object });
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

describe('PUT /studio/posts/{id}/tags', () => {
  it('keeps the title of a post without one null', async () => {
    const app = setup();
    const draft = await createUntitledDraft(app);

    const res = await putTags(app, draft.id, { tags: ['Sea'] });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: null, tags: [{ slug: 'sea', name: 'Sea' }] });
  });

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

describe('PUT /studio/posts/{id}/tags with an invalid body', () => {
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

describe('PUT /studio/posts/{id}/tags names and limits', () => {
  it('a name finds the existing tag with the same slug and keeps its stored name', async () => {
    const app = setup();
    const first = await createDraft(app, 'first');
    const second = await createDraft(app, 'second');
    await putTags(app, first.id, { tags: ['Machine Learning'] });

    const res = await putTags(app, second.id, { tags: ['machine   learning'] });

    expect(res.json<{ tags: unknown }>().tags).toEqual([{ slug: 'machine-learning', name: 'Machine Learning' }]);
    expect(await tagSlugs()).toEqual(['machine-learning']);
  });

  it('a new tag keeps its accents in the name and gets a plain slug', async () => {
    const app = setup();
    const draft = await createDraft(app);

    const res = await putTags(app, draft.id, { tags: ['Café au lait'] });

    expect(res.json<{ tags: unknown }>().tags).toEqual([{ slug: 'cafe-au-lait', name: 'Café au lait' }]);
  });

  it('the same tags again leave updatedAt alone', async () => {
    const app = setup();
    const draft = await createDraft(app);
    await putTags(app, draft.id, { tags: ['a', 'b'] });
    await sql`UPDATE posts SET updated_at = '2026-01-02T00:00:00Z' WHERE id = ${draft.id}`.execute(testDatabase());

    const res = await putTags(app, draft.id, { tags: ['B', 'a'] });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ updatedAt: '2026-01-02T00:00:00.000Z' });
  });

  it.each([
    ['no ASCII letter or digit', '???'],
    ['no ASCII letter or digit, Cyrillic', 'Київ'],
    ['blank', '   '],
    ['51 code points', 'a'.repeat(51)],
  ])('a name with %s gives 400 naming tags.1 and creates nothing', async (_case, name) => {
    const app = setup();
    const draft = await createDraft(app);

    const res = await putTags(app, draft.id, { tags: ['Fine', name] });

    expectBadRequest(res, ['tags.1']);
    expect(await tagSlugs()).toEqual([]);
    expect((await readPost(app, draft.id)).tags).toEqual([]);
  });

  it('names every bad item, not only the first', async () => {
    const app = setup();
    const draft = await createDraft(app);

    const res = await putTags(app, draft.id, { tags: ['???', 'Fine', 'Київ'] });

    expectBadRequest(res, ['tags.0', 'tags.2']);
  });

  it('five different tags pass', async () => {
    const app = setup();
    const draft = await createDraft(app);

    const res = await putTags(app, draft.id, { tags: ['a', 'b', 'c', 'd', 'e'] });

    expect(res.statusCode).toBe(200);
    expect(res.json<{ tags: unknown[] }>().tags).toHaveLength(5);
  });

  it('six different tags give 400 naming tags and create nothing', async () => {
    const app = setup();
    const draft = await createDraft(app);

    const res = await putTags(app, draft.id, { tags: ['a', 'b', 'c', 'd', 'e', 'f'] });

    expectBadRequest(res, ['tags']);
    expect(await tagSlugs()).toEqual([]);
  });

  it('names with the same slug count once, and the first spelling is kept', async () => {
    const app = setup();
    const draft = await createDraft(app);

    const res = await putTags(app, draft.id, { tags: ['Go', 'go', 'GO', 'Rust', 'Python', 'SQL', 'Linux'] });

    expect(res.statusCode).toBe(200);
    expect(res.json<{ tags: { name: string }[] }>().tags.map((tag) => tag.name)).toEqual(['Go', 'Linux', 'Python', 'Rust', 'SQL']);
  });
});

describe('PUT /studio/posts/{id}/tags when a name clashes with another tag', () => {
  it('gives 409, creates nothing and keeps the old tags', async () => {
    const app = setup();
    const draft = await createDraft(app);
    await putTags(app, draft.id, { tags: ['keep'] });
    // The name "Foo" is taken by a tag with another slug, so a new tag "foo" can't be created.
    await testDatabase().insertInto('tags').values({ slug: 'foo-old', name: 'Foo' }).execute();

    const res = await putTags(app, draft.id, { tags: ['new-one', 'foo'] });

    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ title: 'Conflict', status: 409 });
    expect(await tagSlugs()).toEqual(['foo-old', 'keep']);
    expect((await readPost(app, draft.id)).tags).toEqual([{ slug: 'keep', name: 'keep' }]);
  });
});

// The route drops repeated slugs before it calls the store, but the store's
// contract doesn't ask for that: a repeat must not look like a name clash.
describe('the post store given the same slug twice', () => {
  it('sets the tag once instead of reporting name_taken', async () => {
    const draft = await createDraft(setup());

    const result = await testStore().setTags(draft.id, [
      { slug: 'go', name: 'Go' },
      { slug: 'go', name: 'Go' },
    ]);

    expect(result.ok && result.post.tags).toEqual([{ slug: 'go', name: 'Go' }]);
    expect(await tagSlugs()).toEqual(['go']);
  });
});
