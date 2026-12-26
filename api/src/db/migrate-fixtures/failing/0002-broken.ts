import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`SELECT * FROM migrator_test.no_such_table`.execute(db);
}
