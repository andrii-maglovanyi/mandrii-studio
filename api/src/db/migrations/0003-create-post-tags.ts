import { type Kysely, sql } from 'kysely';

// Which tags a post carries. A link means nothing without both ends, so
// deleting either deletes the link. The primary key serves "tags of a post";
// the index on tag_id serves "posts with a tag".
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE post_tags (
      post_id uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
      tag_id  uuid NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
      PRIMARY KEY (post_id, tag_id)
    )`.execute(db);

  await sql`CREATE INDEX post_tags_tag_id_idx ON post_tags (tag_id)`.execute(db);
}
