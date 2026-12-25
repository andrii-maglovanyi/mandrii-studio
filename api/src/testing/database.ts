import type { Kysely } from 'kysely';
import { afterAll, inject } from 'vitest';
import { createDatabase, type DatabaseOptions } from '../db/database.js';
import type { Database } from '../db/types.js';

/** The URL global-setup checked: a loopback database ending in _test. */
export function testDatabaseUrl(): string {
  return inject('testDatabaseUrl');
}

let shared: Kysely<Database> | undefined;

/** One connection pool per test file, closed after the file's tests. */
export function testDatabase(): Kysely<Database> {
  if (!shared) {
    const db = createDatabase(testDatabaseUrl());
    shared = db;
    afterAll(async () => {
      await db.destroy();
      shared = undefined;
    });
  }
  return shared;
}

/** A pool of its own, for example with short timeouts. The caller destroys it. */
export function separateTestDatabase(options: DatabaseOptions): Kysely<Database> {
  return createDatabase(testDatabaseUrl(), options);
}
