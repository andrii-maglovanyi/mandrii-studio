import { type Kysely, sql } from 'kysely';

// A post may have no title (diary-style entries). posts_title_format stays as
// it is: a CHECK on NULL is unknown, which Postgres treats as passing, so NULL
// is allowed while '' and '   ' are still rejected.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE posts ALTER COLUMN title DROP NOT NULL`.execute(db);
}
