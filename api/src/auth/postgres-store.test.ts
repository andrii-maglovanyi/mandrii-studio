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

/** A session made `made` ago and last used `used` ago (Postgres intervals), ending 30 days after it was made. */
async function sessionAged(trx: Kysely<Database>, hash: Buffer, made: string, used: string): Promise<void> {
  await sql`INSERT INTO owner_sessions (token_hash, created_at, last_used_at, expires_at)
    VALUES (${hash}, now() - ${made}::interval, now() - ${used}::interval, now() - ${made}::interval + interval '720 hours')`.execute(trx);
}

describe('owner sessions', () => {
  it('accepts a session just inside both limits', async () => {
    const ok = await atOneInstant(async (trx) => {
      await sessionAged(trx, session, '719 hours 59 minutes 59 seconds', '167 hours 59 minutes 59 seconds');
      return store.checkSession(session, trx);
    });
    expect(ok).toBe(true);
  });

  it('refuses a session made exactly 30 days ago, used a minute ago', async () => {
    const ok = await atOneInstant(async (trx) => {
      await sessionAged(trx, session, '720 hours', '1 minute');
      return store.checkSession(session, trx);
    });
    expect(ok).toBe(false);
  });

  it('refuses a session last used exactly 7 days ago, and keeps refusing it', async () => {
    const results = await atOneInstant(async (trx) => {
      await sessionAged(trx, session, '200 hours', '168 hours');
      return [await store.checkSession(session, trx), await store.checkSession(session, trx)];
    });
    expect(results).toEqual([false, false]);
  });

  it('restarts the 7 days on an accepted check', async () => {
    await atOneInstant((trx) => sessionAged(trx, session, '100 hours', '100 hours'));
    expect(await store.checkSession(session)).toBe(true);
    const { rows } = await sql<{ fresh: boolean }>`SELECT last_used_at > now() - interval '1 minute' AS fresh FROM owner_sessions`.execute(db);
    expect(rows[0]?.fresh).toBe(true);
  });

  it('refuses an unknown session', async () => {
    expect(await store.checkSession(hashToken('never-made'))).toBe(false);
  });

  it('accepts the session a link makes', async () => {
    await store.makeLink(link);
    await store.useLink(link, session);
    expect(await store.checkSession(session)).toBe(true);
  });

  it('ends one session and leaves another', async () => {
    const phone = hashToken('phone-session');
    await atOneInstant(async (trx) => {
      await sessionAged(trx, session, '1 hour', '1 hour');
      await sessionAged(trx, phone, '1 hour', '1 hour');
    });
    await store.endSession(session);
    expect(await store.checkSession(session)).toBe(false);
    expect(await store.checkSession(phone)).toBe(true);
    // Ending it again changes nothing and doesn't fail.
    await expect(store.endSession(session)).resolves.toBeUndefined();
    expect(await store.checkSession(phone)).toBe(true);
  });

  it('deletes ended sessions when a link is used, keeping live ones', async () => {
    const live = hashToken('live-session');
    await atOneInstant(async (trx) => {
      await sessionAged(trx, hashToken('old'), '800 hours', '800 hours');
      await sessionAged(trx, hashToken('idle'), '200 hours', '170 hours');
      await sessionAged(trx, live, '1 hour', '1 hour');
    });
    await store.makeLink(link);
    await store.useLink(link, session);
    const hashes = (await db.selectFrom('owner_sessions').select('token_hash').execute()).map((row) => row.token_hash.toString('hex'));
    expect(new Set(hashes)).toEqual(new Set([live.toString('hex'), session.toString('hex')]));
    expect(hashes).toHaveLength(2);
  });
});
