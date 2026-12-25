import { type Kysely, sql } from 'kysely';

// Contact form messages. The endpoint, the notification retry job and the
// cleanup job come later; nothing deletes messages yet. `\\S` reaches
// Postgres as `\S`.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE contact_messages (
      id               uuid PRIMARY KEY DEFAULT uuidv7(),
      name             text NOT NULL,
      email            text NOT NULL,
      message          text NOT NULL,
      created_at       timestamptz NOT NULL DEFAULT now(),
      -- Hours, not '180 days': adding days follows the session time zone's
      -- calendar, which is an hour off across a daylight-saving change.
      delete_after     timestamptz NOT NULL DEFAULT now() + interval '4320 hours',
      -- NULL: that notification to the owner hasn't been sent yet.
      emailed_at       timestamptz,
      telegram_sent_at timestamptz,
      CONSTRAINT contact_messages_name_format CHECK (char_length(name) <= 100 AND name ~ '\\S'),
      -- Stored as typed. 254 is the longest address SMTP allows; the format
      -- is the app's job (a strict regex here would reject real addresses).
      CONSTRAINT contact_messages_email_length CHECK (char_length(email) BETWEEN 1 AND 254),
      CONSTRAINT contact_messages_message_format CHECK (char_length(message) <= 5000 AND message ~ '\\S')
    )`.execute(db);

  // "Delete my data": find every message whatever the case of the address.
  await sql`CREATE INDEX contact_messages_email_lower_idx ON contact_messages (lower(email))`.execute(db);
  // The cleanup job: WHERE delete_after < now().
  await sql`CREATE INDEX contact_messages_delete_after_idx ON contact_messages (delete_after)`.execute(db);
  // The retry job. A row leaves this index once both notifications are sent.
  await sql`
    CREATE INDEX contact_messages_unsent_idx ON contact_messages (created_at)
    WHERE emailed_at IS NULL OR telegram_sent_at IS NULL`.execute(db);
}
