import { type Kysely, sql } from 'kysely';

// Tag slugs follow the post slug rules. `\\S` reaches Postgres as `\S`.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE tags (
      id         uuid PRIMARY KEY DEFAULT uuidv7(),
      slug       text NOT NULL,
      name       text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT tags_slug_key UNIQUE (slug),
      CONSTRAINT tags_slug_format CHECK (char_length(slug) <= 100 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
      CONSTRAINT tags_name_format CHECK (char_length(name) <= 50 AND name ~ '\\S')
    )`.execute(db);

  // "Machine Learning" and "machine learning" are one tag.
  await sql`CREATE UNIQUE INDEX tags_name_lower_key ON tags (lower(name))`.execute(db);
}
