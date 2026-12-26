import { type Kysely, sql } from 'kysely';

// Rules copied from the API's field rules (posts spec), not imported: a
// migration must mean the same thing forever. `\\S` here reaches Postgres as
// `\S` (a template string turns a lone `\S` into `S`).
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE posts (
      id           uuid PRIMARY KEY DEFAULT uuidv7(),
      slug         text NOT NULL,
      title        text NOT NULL,
      body         text NOT NULL DEFAULT '',
      status       text NOT NULL DEFAULT 'draft',
      published_at timestamptz,
      created_at   timestamptz NOT NULL DEFAULT now(),
      updated_at   timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT posts_slug_key UNIQUE (slug),
      CONSTRAINT posts_slug_format CHECK (char_length(slug) <= 100 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
      CONSTRAINT posts_title_format CHECK (char_length(title) <= 200 AND title ~ '\\S'),
      CONSTRAINT posts_body_length CHECK (char_length(body) <= 100000),
      CONSTRAINT posts_status_valid CHECK (status IN ('draft', 'published')),
      CONSTRAINT posts_published_has_date CHECK (status <> 'published' OR published_at IS NOT NULL)
    )`.execute(db);

  // The public list: WHERE status = 'published' ORDER BY published_at DESC.
  await sql`CREATE INDEX posts_public_list_idx ON posts (published_at DESC) WHERE status = 'published'`.execute(db);
}
