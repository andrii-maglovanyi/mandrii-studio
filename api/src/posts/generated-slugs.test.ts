import type { LightMyRequestResponse } from 'fastify';
import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, separateTestDatabase, testDatabase } from '../testing/database.js';
import { backendPid, waitUntilBlocked } from '../testing/wait-until-blocked.js';
import { createPostgresPostStore } from './postgres-store.js';
import type { Post } from './store.js';
import { testAuth } from '../testing/auth.js';

beforeEach(resetDatabase);
afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  return buildApp({ auth: testAuth(),  store: createPostgresPostStore(testDatabase()) });
}

async function create(payload: Record<string, unknown>) {
  return setup().inject({ method: 'POST', url: '/studio/posts', payload });
}

async function insertSlug(slug: string): Promise<void> {
  await testDatabase().insertInto('posts').values({ slug, title: slug }).execute();
}

describe('a create without a slug (specs/posts "Generated slugs")', () => {
  it('takes the slug of the title', async () => {
    const res = await create({ title: 'Café au lait', body: '' });

    expect(res.statusCode).toBe(201);
    expect(res.json<Post>().slug).toBe('cafe-au-lait');
  });

  it('takes the London date of the request when there is no title', async () => {
    // Only Date is faked, so the database driver's timers keep running.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-06-30T23:30:00Z'));

    const res = await create({ body: 'Went to the sea.' });

    expect(res.statusCode).toBe(201);
    expect(res.json<Post>().slug).toBe('1-july-2027');
  });

  it('takes the date when the title gives no slug', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-30T12:00:00Z'));

    const res = await create({ title: 'Київ', body: '' });

    expect(res.statusCode).toBe(201);
    expect(res.json<Post>().slug).toBe('30-december-2026');
  });

  it('adds the lowest free number when the slug is taken', async () => {
    await insertSlug('hello');
    await insertSlug('hello-2');

    const res = await create({ title: 'Hello', body: '' });

    expect(res.statusCode).toBe(201);
    expect(res.json<Post>().slug).toBe('hello-3');
  });

  it('fills a gap before a higher number', async () => {
    await insertSlug('hello');
    await insertSlug('hello-3');

    const res = await create({ title: 'Hello', body: '' });

    expect(res.json<Post>().slug).toBe('hello-2');
  });

  it("doesn't count a longer slug that only starts the same", async () => {
    await insertSlug('hello-world');

    const res = await create({ title: 'Hello', body: '' });

    expect(res.json<Post>().slug).toBe('hello');
  });

  it('cuts a long base so the number fits in 100 characters, with no hyphen before it', async () => {
    // Twenty "abcd": a 99-character slug. With "-2" it would be 101, so the base is cut
    // to leave room for "-" and four digits (95 characters), which ends on a hyphen
    // ("…abcd-"), and that hyphen must go before the number is added.
    const title = Array.from({ length: 20 }, () => 'abcd').join(' ');
    const first = await create({ title, body: '' });
    expect(first.json<Post>().slug).toHaveLength(99);

    const second = await create({ title, body: '' });
    const slug = second.json<Post>().slug;

    expect(second.statusCode).toBe(201);
    expect(slug).toBe(`${Array.from({ length: 19 }, () => 'abcd').join('-')}-2`);
    expect(slug.length).toBeLessThanOrEqual(100);
    expect(slug).toMatch(/-2$/);
    expect(slug).not.toContain('--');
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it('gives a sent slug no number: a taken one is 409', async () => {
    await insertSlug('hello');

    const res = await create({ title: 'Hello', slug: 'hello', body: '' });

    expect(res.statusCode).toBe(409);
  });
});

describe('a create that races another for the same generated slug', () => {
  it('takes the next number when the slug it chose is committed by someone else first', async () => {
    const app = setup();
    const holder = separateTestDatabase({});
    try {
      // The holder has inserted "hello" but not committed: the create can't see it,
      // chooses "hello", and waits on the unique index until the holder commits.
      let pending: Promise<LightMyRequestResponse> | undefined;
      await holder.transaction().execute(async (trx) => {
        await trx.insertInto('posts').values({ slug: 'hello', title: 'Hello' }).execute();
        pending = app.inject({ method: 'POST', url: '/studio/posts', payload: { title: 'Hello', body: '' } });
        await waitUntilBlocked(testDatabase(), await backendPid(trx));
      });
      const res = await pending!;

      expect(res.statusCode).toBe(201);
      expect(res.json<Post>().slug).toBe('hello-2');
    } finally {
      await holder.destroy();
    }
  });
});

describe('a create that finds no free slug (specs/posts "No free slug found")', () => {
  it('says no free slug was found, not that the slug "" is taken', async () => {
    // The store gives up after five lost races; that it gives up is the store's, the answer the route's.
    const store = createPostgresPostStore(testDatabase());
    const app = buildApp({ auth: testAuth(),  store: { ...store, create: () => Promise.resolve({ ok: false, reason: 'slug_taken' } as const) } });

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { title: 'Hello', body: '' } });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ detail: "Couldn't choose a free slug for the post. Try again." });
  });
});

describe('two untitled creates on the same London day', () => {
  it('give the date, then the date with -2', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-30T12:00:00Z'));

    const first = await create({ body: 'One.' });
    const second = await create({ body: 'Two.' });

    expect(first.json<Post>().slug).toBe('30-december-2026');
    expect(second.json<Post>().slug).toBe('30-december-2026-2');
  });
});

// Third code review: the store itself tries at most five times. A trigger makes every insert
// of this title clash on the slug, as five lost races would, and counts the tries in a
// sequence, which a failed insert doesn't roll back.
describe('a create whose generated slug is taken on every try (specs/posts "No free slug found")', () => {
  it('tries five times, then gives up', async () => {
    const db = testDatabase();
    await sql`DROP SEQUENCE IF EXISTS slug_tries`.execute(db);
    await sql`CREATE SEQUENCE slug_tries`.execute(db);
    await sql`CREATE OR REPLACE FUNCTION always_taken() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM nextval('slug_tries');
        RAISE unique_violation USING CONSTRAINT = 'posts_slug_key', MESSAGE = 'taken';
      END $$`.execute(db);
    await sql`CREATE TRIGGER always_taken BEFORE INSERT ON posts FOR EACH ROW WHEN (NEW.title = 'Always taken') EXECUTE FUNCTION always_taken()`.execute(db);
    try {
      const result = await createPostgresPostStore(db).create({ title: 'Always taken', body: '' });

      expect(result).toEqual({ ok: false, reason: 'slug_taken' });
      const { rows } = await sql<{ tries: string }>`SELECT last_value AS tries FROM slug_tries`.execute(db);
      expect(Number(rows[0]?.tries)).toBe(5);
    } finally {
      await sql`DROP TRIGGER IF EXISTS always_taken ON posts`.execute(db);
      await sql`DROP FUNCTION IF EXISTS always_taken()`.execute(db);
      await sql`DROP SEQUENCE IF EXISTS slug_tries`.execute(db);
    }
  });
});
