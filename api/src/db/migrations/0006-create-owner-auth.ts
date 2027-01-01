import { type Kysely, sql } from 'kysely';

// Owner login (add-owner-login design.md §2). Tokens are 256-bit random values;
// only their SHA-256 hashes are stored, so a leaked row can't be used. Every
// time is Postgres's: a link works while now() < expires_at, a session while
// now() < expires_at and now() < last_used_at + 7 days.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE sign_in_links (
      token_hash bytea PRIMARY KEY,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      -- NULL until the link is used; a used link never works again.
      used_at    timestamptz
    )`.execute(db);

  await sql`
    CREATE TABLE owner_sessions (
      id           uuid PRIMARY KEY DEFAULT uuidv7(),
      token_hash   bytea NOT NULL UNIQUE,
      created_at   timestamptz NOT NULL DEFAULT now(),
      -- Not null: the 7-day check compares with it, and a null would end a
      -- session before its first request.
      last_used_at timestamptz NOT NULL DEFAULT now(),
      expires_at   timestamptz NOT NULL,
      CONSTRAINT owner_sessions_expires_after_created CHECK (expires_at > created_at)
    )`.execute(db);
}
