import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { NewPostBody } from '../posts/schemas.js';
import { resetDatabase, testDatabase } from '../testing/database.js';

// The database's own rules (design.md §3), checked by writing rows directly,
// the way a bug in a later endpoint or a manual psql edit would.

const db = testDatabase();

beforeEach(resetDatabase);

function rejected(promise: Promise<unknown>, code: string, constraint: string) {
  return expect(promise).rejects.toMatchObject({ code, constraint });
}

const insertPost = (values: Record<string, unknown>) =>
  db
    .insertInto('posts')
    .values({ slug: 'hello', title: 'Hello', ...values })
    .returningAll()
    .executeTakeFirstOrThrow();

async function indexDefinition(name: string): Promise<string | undefined> {
  const { rows } = await sql<{ def: string }>`SELECT indexdef AS def FROM pg_indexes WHERE indexname = ${name}`.execute(db);
  return rows[0]?.def;
}

describe('posts table', () => {
  it('stores a post with only the required fields, filling in the defaults', async () => {
    // "Hello" has no letter S: a \S check sent to Postgres as S would reject it.
    const post = await insertPost({ body: '' });
    expect(post).toMatchObject({ slug: 'hello', title: 'Hello', body: '', status: 'draft', published_at: null });
    expect(post.created_at).toBeInstanceOf(Date);
    expect(post.updated_at).toEqual(post.created_at);
  });

  it('rejects a published post without a published_at time', async () => {
    await rejected(insertPost({ status: 'published' }), '23514', 'posts_published_has_date');
  });

  it('stores a published post with a published_at time', async () => {
    const post = await insertPost({ status: 'published', published_at: '2026-12-25T10:00:00Z' });
    expect(post.published_at).toEqual(new Date('2026-12-25T10:00:00Z'));
  });

  it('lets a published post go back to draft and keep its published_at', async () => {
    const post = await insertPost({ status: 'published', published_at: '2026-12-25T10:00:00Z' });
    const draft = await db
      .updateTable('posts')
      .set({ status: 'draft' })
      .where('id', '=', post.id)
      .returningAll()
      .executeTakeFirstOrThrow();
    expect(draft).toMatchObject({ status: 'draft', published_at: new Date('2026-12-25T10:00:00Z') });
  });

  it('rejects a status other than draft or published', async () => {
    await rejected(insertPost({ status: 'archived' }), '23514', 'posts_status_valid');
  });

  it.each(['Hello World', '-hello', 'hello-', 'hello--world', 'a'.repeat(101)])('rejects slug %j', async (slug) => {
    await rejected(insertPost({ slug }), '23514', 'posts_slug_format');
  });

  it('accepts a 100-character slug', async () => {
    await expect(insertPost({ slug: 'a'.repeat(100) })).resolves.toBeDefined();
  });

  it.each(['', '   ', '\t\n', 'x'.repeat(201)])('rejects title %j', async (title) => {
    await rejected(insertPost({ title }), '23514', 'posts_title_format');
  });

  it('accepts a 200-character title', async () => {
    await expect(insertPost({ title: 'x'.repeat(200) })).resolves.toBeDefined();
  });

  it('rejects a body over 100 000 characters and accepts one of exactly 100 000', async () => {
    await rejected(insertPost({ body: 'x'.repeat(100_001) }), '23514', 'posts_body_length');
    await expect(insertPost({ slug: 'long', body: 'x'.repeat(100_000) })).resolves.toBeDefined();
  });

  it('counts characters, not bytes', async () => {
    // 200 emoji are 800 bytes in UTF-8 and 400 UTF-16 units, but 200 characters.
    await expect(insertPost({ title: '😀'.repeat(200) })).resolves.toBeDefined();
  });

  it('rejects a second post with the same slug', async () => {
    await insertPost({});
    await rejected(insertPost({ title: 'Other' }), '23505', 'posts_slug_key');
  });

  it('never rejects a title the API accepts, for any space-like character', async () => {
    // The API's own title pattern, compiled the way Ajv compiles it.
    const { pattern } = NewPostBody.properties.title as { pattern?: string };
    if (pattern === undefined) throw new Error('the title schema has no pattern');
    const apiPattern = new RegExp(pattern, 'u');
    const spaceLike = [
      '\u0085', '\u00a0', '\u1680', '\u180e', '\u2000', '\u2001', '\u2002', '\u2003', '\u2004', '\u2005',
      '\u2006', '\u2007', '\u2008', '\u2009', '\u200a', '\u200b', '\u2028', '\u2029', '\u202f', '\u205f',
      '\u3000', '\ufeff',
    ];
    const accepted = spaceLike.filter((char) => apiPattern.test(char));
    for (const [index, char] of accepted.entries()) {
      await expect(insertPost({ slug: `s${index}`, title: char.repeat(3) }), `U+${char.codePointAt(0)?.toString(16)}`)
        .resolves.toBeDefined();
    }
    // Only the API rejects these (it's the precise check). JavaScript's \s
    // covers them; the database's locale may not.
    expect(spaceLike.filter((char) => !apiPattern.test(char)).length).toBeGreaterThan(0);
  });

  it('indexes published posts by published_at, newest first, for the public list', async () => {
    const def = await indexDefinition('posts_public_list_idx');
    expect(def).toContain('(published_at DESC)');
    expect(def).toContain("WHERE (status = 'published'::text)");
  });
});

describe('ids', () => {
  it('assigns a version 7 UUID when a row has no id', async () => {
    const { id } = await insertPost({});
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('gives a later row on the same connection a larger id', async () => {
    await db.connection().execute(async (connection) => {
      const first = await connection.insertInto('posts').values({ slug: 'a', title: 'A' }).returning('id').executeTakeFirstOrThrow();
      const second = await connection.insertInto('posts').values({ slug: 'b', title: 'B' }).returning('id').executeTakeFirstOrThrow();
      expect(second.id > first.id).toBe(true);
    });
  });

  it('rejects a duplicate id', async () => {
    const { id } = await insertPost({});
    await rejected(insertPost({ id, slug: 'other' }), '23505', 'posts_pkey');
  });
});
