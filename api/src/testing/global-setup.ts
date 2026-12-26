import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import type { TestProject } from 'vitest/node';
import { createMigrationDatabase } from '../db/database.js';
import { describeSetupError, rebuildTestSchema, SetupError } from './rebuild-test-schema.js';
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
    await rebuildTestSchema(db, checked.database);
  } catch (error) {
    if (error instanceof SetupError) throw error;
    throw new Error(describeSetupError(error), { cause: error });
  } finally {
    await db.destroy();
  }

  project.provide('testDatabaseUrl', checked.url);
}
