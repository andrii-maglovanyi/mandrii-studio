import { type Kysely, sql } from 'kysely';
import type { Database } from '../db/types.js';
import type { AuthStore } from './store.js';

/**
 * The advisory lock key every link creation takes (design.md §2), so two at
 * once can't both delete before either insert is visible. Any fixed bigint
 * works; this one spells "signlink" in ASCII hex, so it is easy to spot in
 * pg_locks.
 */
export const signInLinkLock = 0x7369676e6c696e6bn;

// Hours, not days: adding days follows the session time zone's calendar,
// which is an hour off across a daylight-saving change (migration 0004).
const linkLifetime = sql`interval '15 minutes'`;
const sessionLifetime = sql`interval '720 hours'`;
const sessionIdle = sql`interval '168 hours'`;

/** A session that hasn't ended: under 30 days old and used in the last 7 days. */
const sessionLive = sql<boolean>`now() < expires_at AND now() < last_used_at + ${sessionIdle}`;

/** Runs `work` in the caller's transaction when given one, else in a new one. */
function inTransaction<T>(db: Kysely<Database>, work: (trx: Kysely<Database>) => Promise<T>): Promise<T> {
  return db.isTransaction ? work(db) : db.transaction().execute(work);
}

export function createPostgresAuthStore(pool: Kysely<Database>): AuthStore {
  return {
    async makeLink(tokenHash, on = pool) {
      await inTransaction(on, async (trx) => {
        await sql`SELECT pg_advisory_xact_lock(${signInLinkLock})`.execute(trx);
        // Only the newest link may work, so every earlier row goes: unused,
        // used or expired. That is also the links' cleanup.
        await trx.deleteFrom('sign_in_links').execute();
        await trx
          .insertInto('sign_in_links')
          .values({ token_hash: tokenHash, expires_at: sql<Date>`now() + ${linkLifetime}` })
          .execute();
      });
    },

    async deleteLink(tokenHash, on = pool) {
      await on.deleteFrom('sign_in_links').where('token_hash', '=', tokenHash).execute();
    },

    async useLink(linkHash, sessionHash, on = pool) {
      return inTransaction(on, async (trx) => {
        // One statement, so two requests with the same link can't both match.
        const used = await trx
          .updateTable('sign_in_links')
          .set({ used_at: sql<Date>`now()` })
          .where('token_hash', '=', linkHash)
          .where('used_at', 'is', null)
          .where(sql<boolean>`now() < expires_at`)
          .returning('token_hash')
          .executeTakeFirst();
        if (!used) return undefined;
        // The sessions' cleanup: ended rows go, live ones stay.
        await trx.deleteFrom('owner_sessions').where(sql<boolean>`NOT (${sessionLive})`).execute();
        const session = await trx
          .insertInto('owner_sessions')
          .values({ token_hash: sessionHash, expires_at: sql<Date>`now() + ${sessionLifetime}` })
          .returning('expires_at')
          .executeTakeFirstOrThrow();
        return { expiresAt: session.expires_at };
      });
    },

    async checkSession(tokenHash, on = pool) {
      // One statement checks both limits and restarts the 7 days.
      const row = await on
        .updateTable('owner_sessions')
        .set({ last_used_at: sql<Date>`now()` })
        .where('token_hash', '=', tokenHash)
        .where(sessionLive)
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },

    async endSession(tokenHash, on = pool) {
      const row = await on
        .deleteFrom('owner_sessions')
        .where('token_hash', '=', tokenHash)
        .where(sessionLive)
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },
  };
}
