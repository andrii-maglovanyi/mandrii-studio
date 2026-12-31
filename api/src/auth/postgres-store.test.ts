import { type Kysely, sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/types.js';
import { resetDatabase, separateTestDatabase, testDatabase } from '../testing/database.js';
import { backendPid, waitUntilBlocked } from '../testing/wait-until-blocked.js';
import { createPostgresAuthStore, signInLinkLock } from './postgres-store.js';
import { hashToken } from './tokens.js';

const db = testDatabase();
const store = createPostgresAuthStore(db);

beforeEach(resetDatabase);

const link = hashToken('link-token');
const other = hashToken('other-link');
const session = hashToken('session-token');

/** Runs setup and the store call in one transaction, so now() is one instant (design.md §2). */
function atOneInstant<T>(run: (trx: Kysely<Database>) => Promise<T>): Promise<T> {
  return db.transaction().execute(run);
}

/** Makes a link, then moves its times `age` into the past (a Postgres interval). */
async function linkMadeAgo(trx: Kysely<Database>, hash: Buffer, age: string): Promise<void> {
  await store.makeLink(hash, trx);
  await sql`UPDATE sign_in_links SET created_at = now() - ${age}::interval, expires_at = now() - ${age}::interval + interval '15 minutes'
    WHERE token_hash = ${hash}`.execute(trx);
}

const linkRows = () => db.selectFrom('sign_in_links').selectAll().execute();

describe('sign-in links', () => {
  it('works at 14 minutes 59 seconds', async () => {
    const used = await atOneInstant(async (trx) => {
      await linkMadeAgo(trx, link, '14 minutes 59 seconds');
      return store.useLink(link, session, trx);
    });
    expect(used).toBeDefined();
  });

  it('no longer works at exactly 15 minutes', async () => {
    const used = await atOneInstant(async (trx) => {
      await linkMadeAgo(trx, link, '15 minutes');
      return store.useLink(link, session, trx);
    });
    expect(used).toBeUndefined();
  });

  it('works only once', async () => {
    await store.makeLink(link);
    expect(await store.useLink(link, session)).toBeDefined();
    expect(await store.useLink(link, hashToken('second-session'))).toBeUndefined();
  });

  it('works only once when used twice at the same moment', async () => {
    await store.makeLink(link);
    const results = await Promise.all([store.useLink(link, hashToken('a')), store.useLink(link, hashToken('b'))]);
    expect(results.filter((result) => result !== undefined)).toHaveLength(1);
    expect(await db.selectFrom('owner_sessions').select('id').execute()).toHaveLength(1);
  });

  it('gives an unknown link nothing', async () => {
    expect(await store.useLink(hashToken('never-made'), session)).toBeUndefined();
  });

  it('ends an earlier link when a new one is made, keeping only the newest row', async () => {
    await store.makeLink(link);
    await store.makeLink(other);
    expect(await store.useLink(link, session)).toBeUndefined();
    const rows = await linkRows();
    expect(rows.map((row) => row.token_hash)).toEqual([other]);
    expect(await store.useLink(other, session)).toBeDefined();
  });

  it('waits for another link being made (the advisory lock)', async () => {
    const holder = separateTestDatabase({ applicationName: 'test-holder' });
    try {
      let pending: Promise<void> | undefined;
      await holder.transaction().execute(async (trx) => {
        await sql`SELECT pg_advisory_xact_lock(${signInLinkLock})`.execute(trx);
        pending = store.makeLink(link);
        await waitUntilBlocked(db, await backendPid(trx));
      });
      await pending;
      expect((await linkRows()).map((row) => row.token_hash)).toEqual([link]);
    } finally {
      await holder.destroy();
    }
  });

  it('deletes a link', async () => {
    await store.makeLink(link);
    await store.deleteLink(link);
    expect(await linkRows()).toEqual([]);
  });

  it('stores only hashes', async () => {
    await store.makeLink(link);
    await store.useLink(link, session);
    const sessions = await db.selectFrom('owner_sessions').selectAll().execute();
    expect((await linkRows())[0]?.token_hash).toEqual(link);
    expect(sessions[0]?.token_hash).toEqual(session);
    const dump = JSON.stringify([await linkRows(), sessions]);
    expect(dump).not.toContain('link-token');
    expect(dump).not.toContain('session-token');
  });

  it('gives the session an end 30 days after the database time', async () => {
    await store.makeLink(link);
    const used = await store.useLink(link, session);
    const { rows } = await sql<{ end: Date }>`SELECT now() + interval '720 hours' AS end`.execute(db);
    expect(Math.abs(used!.expiresAt.getTime() - rows[0]!.end.getTime())).toBeLessThan(5_000);
  });
});
