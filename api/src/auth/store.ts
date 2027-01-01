import type { Kysely } from 'kysely';
import type { Database } from '../db/types.js';

/**
 * Sign-in links and owner sessions (add-owner-login design.md §2). Every
 * method takes token hashes, never tokens. `on` lets a test run the call
 * inside its own transaction, so `now()` is one instant for setup and check.
 */
export interface AuthStore {
  /** Ends every earlier link and stores a new one, valid for 15 minutes. */
  makeLink(tokenHash: Buffer, on?: Kysely<Database>): Promise<void>;
  /** Removes a link, for example one whose email couldn't be sent. */
  deleteLink(tokenHash: Buffer, on?: Kysely<Database>): Promise<void>;
  /** Uses a fresh, unused link once and makes a session; undefined for any other link. */
  useLink(linkHash: Buffer, sessionHash: Buffer, on?: Kysely<Database>): Promise<{ expiresAt: Date } | undefined>;
  /** Whether a session is valid, restarting its 7 days when it is. */
  checkSession(tokenHash: Buffer, on?: Kysely<Database>): Promise<boolean>;
  /** Ends one session; nothing happens when it had already ended. */
  endSession(tokenHash: Buffer, on?: Kysely<Database>): Promise<void>;
}
