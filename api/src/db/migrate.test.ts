import { fileURLToPath } from 'node:url';
import { type Kysely, sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testDatabaseUrl } from '../testing/database.js';
import { createMigrationDatabase } from './database.js';
import { migrateToLatest } from './migrate.js';
import type { Database } from './types.js';

// Fixture migrations and their bookkeeping live in a throwaway schema, so they
// never touch the real kysely_migration table in public (design.md §4).
const schema = 'migrator_test';
const fixtures = (name: string) => fileURLToPath(new URL(`./migrate-fixtures/${name}`, import.meta.url));

let db: Kysely<Database>;

beforeEach(async () => {
  db ??= createMigrationDatabase(testDatabaseUrl());
  await sql`DROP SCHEMA IF EXISTS migrator_test CASCADE`.execute(db);
  await sql`CREATE SCHEMA migrator_test`.execute(db);
});

afterAll(async () => {
  await sql`DROP SCHEMA IF EXISTS migrator_test CASCADE`.execute(db);
  await db.destroy();
});

function migrate(folder: string) {
  return migrateToLatest(db, { folder: fixtures(folder), migrationTableSchema: schema });
}

async function tables(): Promise<string[]> {
  const { rows } = await sql<{ name: string }>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'migrator_test' AND table_name NOT LIKE 'kysely_%'
    ORDER BY table_name`.execute(db);
  return rows.map((row) => row.name);
}

describe('migrateToLatest', () => {
  it('applies pending migrations in name order and returns their names', async () => {
    // 0002 inserts into the table 0001 creates, so the wrong order fails.
    const result = await migrate('ordered');
    expect(result).toEqual({ ok: true, applied: ['0001-create-a', '0002-insert-into-a'] });
    const { rows } = await sql<{ v: number }>`SELECT v FROM migrator_test.a`.execute(db);
    expect(rows).toEqual([{ v: 2 }]);
  });

  it('applies nothing on a second run', async () => {
    await migrate('ordered');
    expect(await migrate('ordered')).toEqual({ ok: true, applied: [] });
  });

  it('applies neither migration when the second of two fails, and names it', async () => {
    const result = await migrate('failing');
    expect(result).toMatchObject({ ok: false, failed: '0002-broken' });
    expect(await tables()).toEqual([]);
  });

  it('refuses to run when an applied migration is missing from the folder', async () => {
    await migrate('both');
    const result = await migrate('later');
    expect(result).toMatchObject({ ok: false });
    expect(result.ok || String(result.error)).toContain('0001-create-x');
  });

  it('refuses to run when a new migration sorts before an applied one', async () => {
    await migrate('later');
    const result = await migrate('both');
    expect(result).toMatchObject({ ok: false });
    expect(await tables()).toEqual(['y']);
  });
});
