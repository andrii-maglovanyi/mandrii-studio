import type { FastifyServerOptions } from 'fastify';
import type { Kysely } from 'kysely';
import { type App, buildApp } from './app.js';
import type { Config } from './config.js';
import { createPostgresContactStore } from './contact/postgres-store.js';
import type { ServiceUrls } from './contact/routes.js';
import { closeDatabaseOnClose } from './db/database.js';
import type { Database } from './db/types.js';
import { loggerOptions } from './logging.js';
import { createPostgresPostStore } from './posts/postgres-store.js';

/** Only tests set these: a logger that writes to memory, and the fake services' URLs. */
export interface ServerAppOptions {
  logger?: FastifyServerOptions['logger'];
  urls?: Partial<ServiceUrls>;
}

/**
 * The app as server.ts runs it: both stores on the process's pool, the
 * contact configuration, and one close hook that drains notifications
 * still being sent before it destroys the pool (design.md §4). In one
 * place, so tests run the same composition without starting a process.
 * The real Cloudflare, Resend and Telegram URLs and 5 s timeouts are the
 * defaults.
 */
export function createServerApp(config: Config, db: Kysely<Database>, options: ServerAppOptions = {}): App {
  const app = buildApp({
    logger: options.logger === undefined ? loggerOptions(config.mode, config.logLevel) : options.logger,
    store: createPostgresPostStore(db),
    contact: {
      store: createPostgresContactStore(db),
      config: config.contact,
      ...(options.urls ? { urls: options.urls } : {}),
    },
  });
  closeDatabaseOnClose(app, db, { before: app.drainNotifications });
  return app;
}
