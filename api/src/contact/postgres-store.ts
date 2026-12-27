import { type Kysely, sql } from 'kysely';
import type { Database } from '../db/types.js';
import type { ContactStore } from './store.js';

const sentColumn = { email: 'emailed_at', telegram: 'telegram_sent_at' } as const;

export function createPostgresContactStore(db: Kysely<Database>): ContactStore {
  return {
    async create({ name, email, message }) {
      // One INSERT, committed on its own: the message is safe before anyone is notified.
      return db.insertInto('contact_messages').values({ name, email, message }).returning('id').executeTakeFirstOrThrow();
    },

    async markSent(id, kind) {
      const column = sentColumn[kind];
      // statement_timestamp(): the time this update ran, not when its transaction began.
      // `IS NULL`: a retry never moves a time already recorded.
      await db
        .updateTable('contact_messages')
        .set({ [column]: sql<Date>`statement_timestamp()` })
        .where('id', '=', id)
        .where(column, 'is', null)
        .execute();
    },
  };
}
