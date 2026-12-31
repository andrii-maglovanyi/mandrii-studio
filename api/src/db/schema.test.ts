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

  it('stores a post without a title (NULL)', async () => {
    const post = await insertPost({ title: null });
    expect(post.title).toBeNull();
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

const insertTag = (values: Record<string, unknown>) =>
  db
    .insertInto('tags')
    .values({ slug: 'go', name: 'Go', ...values })
    .returningAll()
    .executeTakeFirstOrThrow();

const link = (postId: string, tagId: string) => db.insertInto('post_tags').values({ post_id: postId, tag_id: tagId }).execute();

async function linkCount(): Promise<number> {
  const { count } = await db.selectFrom('post_tags').select((eb) => eb.fn.countAll<string>().as('count')).executeTakeFirstOrThrow();
  return Number(count);
}

describe('tags table', () => {
  it('stores a tag, setting created_at', async () => {
    // "Go" has no letter S (see the posts test).
    const tag = await insertTag({ slug: 'machine-learning', name: 'Machine Learning' });
    expect(tag).toMatchObject({ slug: 'machine-learning', name: 'Machine Learning' });
    expect(tag.created_at).toBeInstanceOf(Date);
    await expect(insertTag({})).resolves.toMatchObject({ name: 'Go' });
  });

  it.each(['Machine Learning', '-ml', 'ml-', 'a'.repeat(101)])('rejects slug %j', async (slug) => {
    await rejected(insertTag({ slug }), '23514', 'tags_slug_format');
  });

  it('rejects a second tag with the same slug', async () => {
    await insertTag({ slug: 'machine-learning', name: 'Machine Learning' });
    await rejected(insertTag({ slug: 'machine-learning', name: 'ML' }), '23505', 'tags_slug_key');
  });

  it('rejects a name that differs only in case', async () => {
    await insertTag({ slug: 'machine-learning', name: 'Machine Learning' });
    await rejected(insertTag({ slug: 'ml', name: 'machine learning' }), '23505', 'tags_name_lower_key');
  });

  it.each(['', '   ', 'x'.repeat(51)])('rejects name %j', async (name) => {
    await rejected(insertTag({ name }), '23514', 'tags_name_format');
  });

  it('accepts a 50-character name', async () => {
    await expect(insertTag({ name: 'x'.repeat(50) })).resolves.toBeDefined();
  });
});

describe('post_tags table', () => {
  it('links a post to two tags', async () => {
    const post = await insertPost({});
    const [a, b] = [await insertTag({ slug: 'a', name: 'A' }), await insertTag({ slug: 'b', name: 'B' })];
    await link(post.id, a.id);
    await link(post.id, b.id);
    expect(await linkCount()).toBe(2);
  });

  it('rejects the same link twice', async () => {
    const post = await insertPost({});
    const tag = await insertTag({});
    await link(post.id, tag.id);
    await rejected(link(post.id, tag.id), '23505', 'post_tags_pkey');
  });

  it('rejects a link to a post or tag that does not exist', async () => {
    const post = await insertPost({});
    const tag = await insertTag({});
    const missing = '01900000-0000-7000-8000-000000000000';
    await rejected(link(missing, tag.id), '23503', 'post_tags_post_id_fkey');
    await rejected(link(post.id, missing), '23503', 'post_tags_tag_id_fkey');
  });

  it('deletes the links of a deleted post, and keeps the tag', async () => {
    const post = await insertPost({});
    const tag = await insertTag({});
    await link(post.id, tag.id);
    await db.deleteFrom('posts').where('id', '=', post.id).execute();
    expect(await linkCount()).toBe(0);
    expect(await db.selectFrom('tags').select('id').execute()).toEqual([{ id: tag.id }]);
  });

  it('deletes the links of a deleted tag, and keeps the post', async () => {
    const post = await insertPost({});
    const tag = await insertTag({});
    await link(post.id, tag.id);
    await db.deleteFrom('tags').where('id', '=', tag.id).execute();
    expect(await linkCount()).toBe(0);
    expect(await db.selectFrom('posts').select('id').execute()).toEqual([{ id: post.id }]);
  });

  it('indexes links by tag, for "posts with this tag"', async () => {
    expect(await indexDefinition('post_tags_tag_id_idx')).toContain('(tag_id)');
  });
});

const insertMessage = (values: Record<string, unknown>) =>
  db
    .insertInto('contact_messages')
    .values({ name: 'Ann', email: 'Ann@Example.com', message: 'Hi', ...values })
    .returningAll()
    .executeTakeFirstOrThrow();

describe('contact_messages table', () => {
  it('stores a message, keeping the email exactly as typed', async () => {
    // "Hi" and "Ann" have no letter S (see the posts test).
    const stored = await insertMessage({ message: 'Hello' });
    expect(stored).toMatchObject({ name: 'Ann', email: 'Ann@Example.com', message: 'Hello' });
    expect(stored.created_at).toBeInstanceOf(Date);
  });

  it.each([
    ['a blank name', 'name', '   ', 'contact_messages_name_format'],
    ['a 101-character name', 'name', 'x'.repeat(101), 'contact_messages_name_format'],
    ['an empty email', 'email', '', 'contact_messages_email_length'],
    ['a 255-character email', 'email', `${'x'.repeat(243)}@example.com`, 'contact_messages_email_length'],
    ['an empty message', 'message', '', 'contact_messages_message_format'],
    ['a blank message', 'message', ' \n ', 'contact_messages_message_format'],
    ['a 5001-character message', 'message', 'x'.repeat(5001), 'contact_messages_message_format'],
  ])('rejects %s', async (_label, field, value, constraint) => {
    await rejected(insertMessage({ [field]: value }), '23514', constraint);
  });

  it('accepts the longest allowed values', async () => {
    const values = { name: 'x'.repeat(100), email: `${'x'.repeat(242)}@example.com`, message: 'x'.repeat(5000) };
    await expect(insertMessage(values)).resolves.toMatchObject({ name: values.name });
  });

  it.each(['name', 'email', 'message', 'delete_after'])('rejects a message with %s set to NULL', async (field) => {
    await expect(insertMessage({ [field]: null })).rejects.toMatchObject({ code: '23502', column: field });
  });

  it('sets delete_after to exactly 4320 hours after created_at, whatever the session time zone', async () => {
    // Europe/London changes clocks twice a year, so "180 days" in that zone is
    // sometimes 4319 or 4321 hours. The default must be exact.
    const hours = await db.connection().execute(async (connection) => {
      await sql`SET TIME ZONE 'Europe/London'`.execute(connection);
      const { id } = await connection.insertInto('contact_messages').values({ name: 'Ann', email: 'a@b.c', message: 'Hi' }).returning('id').executeTakeFirstOrThrow();
      const { rows } = await sql<{ hours: string }>`
        SELECT extract(epoch FROM delete_after - created_at) / 3600 AS hours
        FROM contact_messages WHERE id = ${id}`.execute(connection);
      await sql`RESET TIME ZONE`.execute(connection);
      return Number(rows[0]?.hours);
    });
    expect(hours).toBe(4320);
  });

  it('starts with both notifications unsent', async () => {
    const stored = await insertMessage({});
    expect(stored).toMatchObject({ emailed_at: null, telegram_sent_at: null });
  });

  it('keeps a message waiting until both notifications are sent', async () => {
    const { id } = await insertMessage({ emailed_at: '2026-12-25T10:00:00Z' });
    const waiting = () =>
      db
        .selectFrom('contact_messages')
        .select('id')
        .where((eb) => eb.or([eb('emailed_at', 'is', null), eb('telegram_sent_at', 'is', null)]))
        .execute();
    expect(await waiting()).toEqual([{ id }]);
    await db.updateTable('contact_messages').set({ telegram_sent_at: '2026-12-25T10:01:00Z' }).where('id', '=', id).execute();
    expect(await waiting()).toEqual([]);
  });

  it('finds messages by email regardless of case, and not other addresses', async () => {
    await insertMessage({ email: 'Ann@Example.com' });
    await insertMessage({ email: 'ann@example.com' });
    const byEmail = (email: string) =>
      db.selectFrom('contact_messages').select('email').where(sql<string>`lower(email)`, '=', sql<string>`lower(${email})`).execute();
    expect(await byEmail('ANN@example.COM')).toHaveLength(2);
    expect(await byEmail('anna@example.com')).toEqual([]);
  });

  it('indexes lower(email), delete_after, and the messages still waiting for a notification', async () => {
    expect(await indexDefinition('contact_messages_email_lower_idx')).toContain('(lower(email))');
    expect(await indexDefinition('contact_messages_delete_after_idx')).toContain('(delete_after)');
    const unsent = await indexDefinition('contact_messages_unsent_idx');
    expect(unsent).toContain('(created_at)');
    expect(unsent).toContain('WHERE ((emailed_at IS NULL) OR (telegram_sent_at IS NULL))');
  });
});

describe('sign-in links and owner sessions', () => {
  const hash = (byte: number) => Buffer.alloc(32, byte);
  const later = sql<Date>`now() + interval '30 days'`;

  async function columns(table: string) {
    const { rows } = await sql<{ name: string; type: string; nullable: string; default: string | null }>`
      SELECT column_name AS name, data_type AS type, is_nullable AS nullable, column_default AS default
      FROM information_schema.columns WHERE table_name = ${table} ORDER BY ordinal_position`.execute(db);
    return rows;
  }

  it('has the columns of design.md §2', async () => {
    expect(await columns('sign_in_links')).toEqual([
      { name: 'token_hash', type: 'bytea', nullable: 'NO', default: null },
      { name: 'created_at', type: 'timestamp with time zone', nullable: 'NO', default: 'now()' },
      { name: 'expires_at', type: 'timestamp with time zone', nullable: 'NO', default: null },
      { name: 'used_at', type: 'timestamp with time zone', nullable: 'YES', default: null },
    ]);
    expect(await columns('owner_sessions')).toEqual([
      { name: 'id', type: 'uuid', nullable: 'NO', default: 'uuidv7()' },
      { name: 'token_hash', type: 'bytea', nullable: 'NO', default: null },
      { name: 'created_at', type: 'timestamp with time zone', nullable: 'NO', default: 'now()' },
      { name: 'last_used_at', type: 'timestamp with time zone', nullable: 'NO', default: 'now()' },
      { name: 'expires_at', type: 'timestamp with time zone', nullable: 'NO', default: null },
    ]);
  });

  it('fills in created_at and last_used_at for a session given only its hash and end', async () => {
    const session = await db
      .insertInto('owner_sessions')
      .values({ token_hash: hash(1), expires_at: later })
      .returningAll()
      .executeTakeFirstOrThrow();
    expect(session.created_at).toBeInstanceOf(Date);
    expect(session.last_used_at).toEqual(session.created_at);
  });

  it('refuses a session with no last_used_at', async () => {
    const insert = sql`INSERT INTO owner_sessions (token_hash, expires_at, last_used_at) VALUES (${hash(1)}, now() + interval '1 day', NULL)`.execute(db);
    await expect(insert).rejects.toMatchObject({ code: '23502', column: 'last_used_at' });
  });

  it('refuses two sessions with the same token hash', async () => {
    await db.insertInto('owner_sessions').values({ token_hash: hash(1), expires_at: later }).execute();
    await rejected(db.insertInto('owner_sessions').values({ token_hash: hash(1), expires_at: later }).execute(), '23505', 'owner_sessions_token_hash_key');
  });

  it('refuses a session that ends when it starts', async () => {
    await rejected(
      db.insertInto('owner_sessions').values({ token_hash: hash(1), expires_at: sql<Date>`now()` }).execute(),
      '23514',
      'owner_sessions_expires_after_created',
    );
  });

  it('refuses two links with the same token hash', async () => {
    await db.insertInto('sign_in_links').values({ token_hash: hash(2), expires_at: later }).execute();
    await rejected(db.insertInto('sign_in_links').values({ token_hash: hash(2), expires_at: later }).execute(), '23505', 'sign_in_links_pkey');
  });

  it('gives a session a version 7 UUID', async () => {
    const { id } = await db.insertInto('owner_sessions').values({ token_hash: hash(3), expires_at: later }).returning('id').executeTakeFirstOrThrow();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('ids', () => {
  it('assigns a version 7 UUID when a row has no id', async () => {
    const v7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect((await insertPost({})).id).toMatch(v7);
    expect((await insertTag({})).id).toMatch(v7);
    expect((await insertMessage({})).id).toMatch(v7);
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
