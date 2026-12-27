import { sql } from 'kysely';
import { buildApp } from './app.js';
import { readConfig } from './config.js';
import { createPostgresContactStore } from './contact/postgres-store.js';
import { closeDatabaseOnClose, createDatabase } from './db/database.js';
import { loggerOptions } from './logging.js';
import { createPostgresPostStore } from './posts/postgres-store.js';
import { handleShutdown } from './shutdown.js';

const result = readConfig(process.env);
if (!result.ok) {
  // Plain text for the person reading a failed deploy. The logger isn't
  // built yet: its format depends on NODE_ENV, which may be the bad value.
  const lines = result.errors.map((error) => '  ' + error + '\n').join('');
  process.stderr.write(`Invalid configuration:\n${lines}`);
  process.exit(1);
}
const { mode, port, host, logLevel, databaseUrl, contact } = result.config;

// The pool belongs to the process, not the app: the app only gets a store.
const db = createDatabase(databaseUrl, {
  // An idle connection dropped (say, by a database restart). The pool has
  // already discarded it and connects again on the next query. Only called
  // after a query, so `app` below exists by then.
  onPoolError: (error) => app.log.error({ err: error }, 'database connection lost'),
});
// The real Cloudflare, Resend and Telegram URLs and 5 s timeouts are the defaults.
const app = buildApp({
  logger: loggerOptions(mode, logLevel),
  store: createPostgresPostStore(db),
  contact: { store: createPostgresContactStore(db), config: contact },
});
// Notifications still being sent finish (or time out) before the pool closes.
closeDatabaseOnClose(app, db, { before: app.drainNotifications });

// Registered before the database check, so a signal at any point after this
// gets the graceful exit. Startup asks `shutdown.started()` before each step:
// once shutdown owns the process, startup stops and leaves the exit to it.
const shutdown = handleShutdown(app, { signals: process, exit: (code) => process.exit(code) });

await start();

async function start(): Promise<void> {
  // Fail fast, like the configuration check: a wrong DATABASE_URL should be a
  // failed start, not an error on the first visitor's request. pg's messages
  // name the host, port and user, never the password.
  try {
    await sql`SELECT 1`.execute(db);
  } catch (error) {
    // Shutdown closed the pool under the check: not a database problem.
    if (shutdown.started()) return;
    app.log.error({ err: error }, 'database unreachable');
    await db.destroy();
    process.exit(1);
  }
  if (shutdown.started()) return;

  try {
    await app.listen({ port, host });
  } catch (error) {
    if (shutdown.started()) return;
    // For example EADDRINUSE: the port is taken. Never run half-started.
    app.log.error({ err: error }, 'could not listen');
    process.exit(1);
  }
}
