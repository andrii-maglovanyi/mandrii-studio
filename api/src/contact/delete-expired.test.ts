import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase, testDatabase } from '../testing/database.js';
import { createPostgresContactStore } from './postgres-store.js';

beforeEach(resetDatabase);

/** Inserts a message whose delete_after is `minutes` from the database's now (negative: past). */
async function messageExpiringIn(minutes: number, values: { emailed_at?: string; telegram_sent_at?: string } = {}) {
  const { id } = await testDatabase()
    .insertInto('contact_messages')
    .values({ name: 'Ann', email: 'ann@example.com', message: 'Hi', delete_after: sql<Date>`now() + make_interval(mins => ${minutes})`, ...values })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

const byText = (a: string, b: string) => a.localeCompare(b);

/** The ids left in the table, sorted so a comparison doesn't depend on row order. */
async function remainingIds(): Promise<string[]> {
  const rows = await testDatabase().selectFrom('contact_messages').select('id').execute();
  return rows.map((row) => row.id).toSorted(byText);
}

describe('deleteExpired', () => {
  it('deletes the messages past delete_after, notified or not, keeps the rest, and returns the count', async () => {
    const sent = '2026-12-01T10:00:00Z';
    await messageExpiringIn(-1, { emailed_at: sent, telegram_sent_at: sent });
    await messageExpiringIn(-1);
    const kept = await messageExpiringIn(1);
    const keptUnsent = await messageExpiringIn(60 * 24 * 179);

    const deleted = await createPostgresContactStore(testDatabase()).deleteExpired();

    expect(deleted).toBe(2);
    expect(await remainingIds()).toEqual([kept, keptUnsent].toSorted(byText));
  });

  it('returns 0 when nothing has expired', async () => {
    const kept = await messageExpiringIn(1);

    expect(await createPostgresContactStore(testDatabase()).deleteExpired()).toBe(0);
    expect(await remainingIds()).toEqual([kept]);
  });
});
