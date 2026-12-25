import type { FastifyInstance } from 'fastify';
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Database } from './types.js';

export interface DatabaseOptions {
  /** Called when an idle pooled connection fails (for example the database restarted). */
  onPoolError?: (error: Error) => void;
  connectionTimeoutMs?: number;
  statementTimeoutMs?: number;
  queryTimeoutMs?: number;
  applicationName?: string;
}

function kysely(pool: pg.Pool): Kysely<Database> {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}

/**
 * The API's connection pool (design.md §5). Every limit is finite: pg waits
 * forever for a connection by default, so an unreachable database would hang
 * every request. Worst case before a request fails: 3 s to connect + 6 s for
 * a query on a connection that died silently = 9 s, under the posts spec's 10.
 */
export function createDatabase(url: string, options: DatabaseOptions = {}): Kysely<Database> {
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: options.connectionTimeoutMs ?? 3_000,
    // Server side: cancels a runaway query. Below the 10 s shutdown deadline.
    statement_timeout: options.statementTimeoutMs ?? 5_000,
    // Client side: for a connection that died silently, where the server can't cancel.
    query_timeout: options.queryTimeoutMs ?? 6_000,
    application_name: options.applicationName ?? 'mandrii-api',
  });
  // Without a listener, Node turns the pool's 'error' event into a crash.
  // The pool has already dropped the broken connection and opens a new one
  // on the next query, so reporting it is enough.
  const onPoolError = options.onPoolError ?? (() => {});
  pool.on('error', (error) => onPoolError(error));
  return kysely(pool);
}

/**
 * The connection `npm run migrate` uses. Unlike the API, it has no statement
 * timeout: building an index or rewriting a table can take minutes. It does
 * give up after 5 s waiting for a lock, so it can't queue every API query
 * behind itself.
 */
export function createMigrationDatabase(url: string): Kysely<Database> {
  return kysely(
    new pg.Pool({
      connectionString: url,
      max: 1,
      connectionTimeoutMillis: 3_000,
      statement_timeout: 0,
      lock_timeout: 5_000,
      application_name: 'mandrii-migrate',
    }),
  );
}

/**
 * Closes the pool when the app closes. Fastify runs onClose hooks after the
 * listener has stopped and requests in flight have finished, so no request
 * loses its connection. The shutdown deadline still applies if this hangs.
 */
export function closeDatabaseOnClose(app: FastifyInstance, db: Kysely<Database>): void {
  app.addHook('onClose', async () => {
    await db.destroy();
  });
}
