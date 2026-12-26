import { type Kysely, sql } from 'kysely';
import { migrateToLatest } from '../db/migrate.js';

/** A setup failure whose message already says what happened. */
export class SetupError extends Error {}

/** Node's socket errors: nothing answered at the address. */
const socketErrors = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENOTFOUND', 'EAI_AGAIN']);

/** A one-line reason for a failed test-database setup, with what to do about it. */
export function describeSetupError(error: unknown): string {
  const code = (error as { code?: unknown }).code;
  // Node's AggregateError (both 127.0.0.1 and ::1 refused) has an empty message.
  const message = error instanceof Error ? error.message : String(error);
  const reason = message || (typeof code === 'string' ? code : 'unknown error');
  if (code === '3D000') {
    return 'The test database does not exist. The Docker volume is probably older than db/init/01-test-db.sql: reset it with `docker compose down -v` (deletes local data), then `docker compose up -d --wait`.';
  }
  // SQLSTATE class 08 is a connection failure; pg's own connect timeout has no code.
  const unreachable =
    (typeof code === 'string' && (socketErrors.has(code) || code.startsWith('08'))) ||
    (code === undefined && /timeout|terminated/i.test(reason));
  if (unreachable) return `Can't reach the test database (${reason}). Start it with \`docker compose up -d --wait\`.`;
  if (typeof code === 'string' && code.startsWith('28')) {
    return `Can't log in to the test database (${reason}). Check the password in TEST_DATABASE_URL.`;
  }
  return `Rebuilding the test database failed (${reason}).`;
}

/**
 * Empties the test database's public schema and applies every migration.
 * First confirms the session really is on the database the URL check
 * approved: the check reads the URL, and this reads the server, so a URL
 * that connects somewhere unexpected still can't get a DROP.
 */
export async function rebuildTestSchema<DB>(db: Kysely<DB>, expectedDatabase: string): Promise<void> {
  // One connection for the check and the drop, so they can't land on different servers.
  await db.connection().execute(async (connection) => {
    const { rows } = await sql<{ name: string }>`SELECT current_database() AS name`.execute(connection);
    if (rows[0]?.name !== expectedDatabase) {
      throw new SetupError('The test run connected to a different database than TEST_DATABASE_URL names; nothing was changed.');
    }
    await sql`DROP SCHEMA IF EXISTS public CASCADE`.execute(connection);
    await sql`CREATE SCHEMA public`.execute(connection);
  });
  const migrated = await migrateToLatest(db);
  if (!migrated.ok) {
    const where = migrated.failed === undefined ? '' : ' at ' + migrated.failed;
    throw new SetupError(`Migrating the test database failed${where}.`, { cause: migrated.error });
  }
}
