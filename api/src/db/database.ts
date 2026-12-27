import type { FastifyInstance } from 'fastify';
import { Kysely, type KyselyConfig, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Database } from './types.js';

export interface DatabaseOptions {
  /** Called when an idle pooled connection fails (for example the database restarted). */
  onPoolError?: (error: Error) => void;
  connectionTimeoutMs?: number;
  statementTimeoutMs?: number;
  queryTimeoutMs?: number;
  applicationName?: string;
  /** Pool size; tests use 1 to force connection reuse. */
  max?: number;
  /** Kysely's statement log. Only tests set it, to count or inspect queries. */
  log?: KyselyConfig['log'];
}

/**
 * A pg client that ends its connection when a query times out client side
 * (`query_timeout`). pg reports the timeout but leaves the hung query active
 * on the connection, and the pool would hand that connection out again, so
 * every later query would queue behind the hung one. `end()` with a query
 * still active destroys the socket and marks the client as ending, which
 * makes the pool discard it on release (pg-pool checks `_ending`).
 */
class DropOnTimeoutClient extends pg.Client {
  constructor(config?: string | pg.ClientConfig) {
    super(config);
    const query = this.query.bind(this) as (...args: unknown[]) => unknown;
    this.query = ((...args: unknown[]) => {
      const result = query(...args);
      // Kysely uses the promise form; anything else passes through untouched.
      if (!(result instanceof Promise)) return result;
      return result.catch((error: unknown) => {
        // pg 8.23's exact message for query_timeout (client.js). If a pg
        // update renames it, the freezable-proxy test in database.test.ts fails.
        if (error instanceof Error && error.message === 'Query read timeout') {
          // Errors from closing a dead socket don't matter: it's gone either way.
          this.end().catch(() => {});
        }
        throw error;
      });
    }) as typeof this.query;
  }
}

function kysely(pool: pg.Pool, log?: KyselyConfig['log']): Kysely<Database> {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }), ...(log && { log }) });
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
    Client: DropOnTimeoutClient,
    max: options.max ?? 10,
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
  return kysely(pool, options.log);
}

/**
 * The connection `npm run migrate` uses. Unlike the API, it has no statement
 * timeout: building an index or rewriting a table can take minutes. It does
 * give up after 5 s waiting for a lock, so it can't queue every API query
 * behind itself.
 */
export function createMigrationDatabase(
  url: string,
  options: Pick<DatabaseOptions, 'onPoolError'> = {},
): Kysely<Database> {
  const pool = new pg.Pool({
    connectionString: url,
    max: 1,
    connectionTimeoutMillis: 3_000,
    statement_timeout: 0,
    lock_timeout: 5_000,
    application_name: 'mandrii-migrate',
  });
  // As for the API pool: an unhandled 'error' event would crash the process.
  const onPoolError = options.onPoolError ?? (() => {});
  pool.on('error', (error) => onPoolError(error));
  return kysely(pool);
}

/**
 * Closes the pool when the app closes. Fastify runs onClose hooks after the
 * listener has stopped and requests in flight have finished, so no request
 * loses its connection. `before` runs first, in the same hook: the app's
 * `drainNotifications`, so a notification still being sent can record its
 * time. One hook doing both in order means no registration order can close
 * the pool under it (design.md §4). The shutdown deadline still applies if
 * this hangs.
 */
export function closeDatabaseOnClose(
  app: FastifyInstance,
  db: Kysely<Database>,
  options: { before?: () => Promise<void> } = {},
): void {
  app.addHook('onClose', async () => {
    await options.before?.();
    await db.destroy();
  });
}
