import { type Kysely, sql } from 'kysely';
import type { Database } from '../db/types.js';

/**
 * Waits until some API connection is waiting for a lock, which is how a test
 * knows its request has reached the lock another transaction holds. Use it
 * instead of a fixed sleep: if the code under test never waits, this times
 * out and the test fails. Looks at connections named `mandrii-api` (the
 * default pool name), so the test's own holder connection doesn't count.
 */
export async function waitUntilBlocked(db: Kysely<Database>, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { rows } = await sql<{ blocked: string }>`
      SELECT count(*) AS blocked FROM pg_stat_activity
      WHERE datname = current_database() AND application_name = 'mandrii-api' AND wait_event_type = 'Lock'`.execute(db);
    if (Number(rows[0]?.blocked) > 0) return;
    if (Date.now() > deadline) throw new Error('timed out waiting for a request to block on a lock');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
