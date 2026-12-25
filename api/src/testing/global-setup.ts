import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { sql } from 'kysely';
import type { TestProject } from 'vitest/node';
import { createMigrationDatabase } from '../db/database.js';
import { migrateToLatest } from '../db/migrate.js';
import { checkTestDatabaseUrl } from './test-database-url.js';

declare module 'vitest' {
  interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

const envFile = new URL('../../../.env', import.meta.url);

/**
 * Reads TEST_DATABASE_URL from the environment, or else from the repo's .env.
 * Only that one variable is taken from the file: loading the whole file would
 * put DATABASE_URL in the environment every test worker inherits.
 */
function readEnv(): { testUrl: string | undefined; appUrl: string | undefined } {
  const file = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  return {
    testUrl: process.env.TEST_DATABASE_URL || file.TEST_DATABASE_URL,
    appUrl: process.env.DATABASE_URL || file.DATABASE_URL,
  };
}

function describeConnectionError(error: unknown): string {
  const code = (error as { code?: unknown }).code;
  if (code === '3D000') {
    return 'The test database does not exist. The Docker volume is probably older than db/init/01-test-db.sql: reset it with `docker compose down -v` (deletes local data), then `docker compose up -d --wait`.';
  }
  const reason = error instanceof Error ? error.message : String(error);
  return `Can't reach the test database (${reason}). Start it with \`docker compose up -d --wait\`.`;
}

/**
 * Vitest globalSetup: checks the test database URL, hides DATABASE_URL from
 * tests, and rebuilds the test schema from empty (design.md §8).
 */
export default async function setup(project: TestProject): Promise<void> {
  const { testUrl, appUrl } = readEnv();
  const checked = checkTestDatabaseUrl(testUrl, appUrl);
  if (!checked.ok) throw new Error(checked.error);

  // Nothing in a test may reach the app's database by accident.
  delete process.env.DATABASE_URL;

  // Every run starts from an empty schema and applies every migration, so the
  // migrations are proven from zero and an edited branch migration takes effect.
  const db = createMigrationDatabase(checked.url);
  try {
    try {
      await sql`DROP SCHEMA IF EXISTS public CASCADE`.execute(db);
      await sql`CREATE SCHEMA public`.execute(db);
    } catch (error) {
      throw new Error(describeConnectionError(error), { cause: error });
    }
    const migrated = await migrateToLatest(db);
    if (!migrated.ok) {
      const where = migrated.failed === undefined ? '' : ' at ' + migrated.failed;
      throw new Error(`Migrating the test database failed${where}.`, { cause: migrated.error });
    }
  } finally {
    await db.destroy();
  }

  project.provide('testDatabaseUrl', checked.url);
}
