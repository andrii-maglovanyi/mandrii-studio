import { type Kysely, sql } from 'kysely';
import type { Database } from '../db/types.js';
import type { ContactStore, ExpiredMessageStore } from './store.js';

const sentColumn = { email: 'emailed_at', telegram: 'telegram_sent_at' } as const;

export function createPostgresContactStore(db: Kysely<Database>): ContactStore & ExpiredMessageStore {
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

    async deleteExpired() {
      // The database's clock, through contact_messages_delete_after_idx. Running it twice,
      // or from two processes at once, deletes each row once: no lock needed.
      const result = await db.deleteFrom('contact_messages').where('delete_after', '<', sql<Date>`now()`).executeTakeFirst();
      return Number(result.numDeletedRows);
    },
  };
}
