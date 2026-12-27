import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import { afterAll, inject } from 'vitest';
import { createDatabase, type DatabaseOptions } from '../db/database.js';
import type { Database } from '../db/types.js';
import { createPostgresPostStore } from '../posts/postgres-store.js';
import type { PostStore } from '../posts/store.js';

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

/**
 * Empties every table the migrations created, so each test starts clean.
 * Reads the table list from the database, so new tables need no change here.
 */
export async function resetDatabase(): Promise<void> {
  const db = testDatabase();
  const { rows } = await sql<{ name: string }>`
    SELECT tablename AS name FROM pg_tables
    WHERE schemaname = 'public' AND tablename NOT LIKE 'kysely_%'`.execute(db);
  if (rows.length === 0) return;
  const tables = sql.join(rows.map((row) => sql.id(row.name)));
  await sql`TRUNCATE ${tables} CASCADE`.execute(db);
}

/** A pool of its own, for example with short timeouts. The caller destroys it. */
export function separateTestDatabase(options: DatabaseOptions): Kysely<Database> {
  return createDatabase(testDatabaseUrl(), options);
}

/** The Postgres post store on this file's test pool. */
export function testStore(): PostStore {
  return createPostgresPostStore(testDatabase());
}

export interface LoggedDatabase {
  db: Kysely<Database>;
  /** Every statement Kysely ran, with its parameters, in order. */
  queries: { sql: string; parameters: readonly unknown[] }[];
  destroy(): Promise<void>;
}

/**
 * A pool of its own on the test database that records every statement. For
 * tests that assert how many queries a request makes or what they carry; the
 * production code has no such hook. The caller calls `destroy()`.
 */
export function loggedTestDatabase(): LoggedDatabase {
  const queries: LoggedDatabase['queries'] = [];
  const db = new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: testDatabaseUrl(), max: 5 }) }),
    log: (event) => {
      if (event.level === 'query') queries.push({ sql: event.query.sql, parameters: event.query.parameters });
    },
  });
  return { db, queries, destroy: () => db.destroy() };
}
