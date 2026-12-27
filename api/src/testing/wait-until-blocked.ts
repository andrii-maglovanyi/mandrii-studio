import { type Kysely, sql } from 'kysely';
import type { Database } from '../db/types.js';

/** The server process id of a connection, for example a test's holder transaction. */
export async function backendPid(conn: Kysely<Database>): Promise<number> {
  const { rows } = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(conn);
  return rows[0]!.pid;
}

/**
 * Waits until some connection is waiting for a lock that `holderPid` holds,
 * which is how a test knows its request has reached that lock. Use it instead
 * of a fixed sleep: if the code under test never waits, this fails. `db` must
 * be another connection than the holder, so each check sees fresh activity.
 * The timeout stays below Vitest's 5 s, so this message is the one reported.
 */
export async function waitUntilBlocked(db: Kysely<Database>, holderPid: number, timeoutMs = 3_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { rows } = await sql<{ blocked: string }>`
      SELECT count(*) AS blocked FROM pg_stat_activity
      WHERE ${holderPid}::int = ANY(pg_blocking_pids(pid))`.execute(db);
    if (Number(rows[0]?.blocked) > 0) return;
    if (Date.now() > deadline) throw new Error(`timed out waiting for a request to block on process ${String(holderPid)}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
