import { type Kysely, sql } from 'kysely';

// Records the session limits the migration runs under.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`CREATE TABLE migrator_test.settings AS
    SELECT current_setting('statement_timeout') AS statement_timeout,
           current_setting('lock_timeout') AS lock_timeout`.execute(db);
}
