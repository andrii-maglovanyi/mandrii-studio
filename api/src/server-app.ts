import type { FastifyServerOptions } from 'fastify';
import type { Kysely } from 'kysely';
import { type App, buildApp } from './app.js';
import type { Config } from './config.js';
import { type Cleanup, startContactCleanup } from './contact/cleanup.js';
import { createPostgresContactStore } from './contact/postgres-store.js';
import type { ServiceUrls } from './contact/routes.js';
import { createPostgresAuthStore } from './auth/postgres-store.js';
import { closeDatabaseOnClose } from './db/database.js';
import type { Database } from './db/types.js';
import { loggerOptions } from './logging.js';
import { createPostgresPostStore } from './posts/postgres-store.js';

/** Only tests set these: a logger that writes to memory, the fake services' URLs and a short cleanup interval. */
export interface ServerAppOptions {
  logger?: FastifyServerOptions['logger'];
  urls?: Partial<ServiceUrls>;
  cleanupIntervalMs?: number;
}

/**
 * The app as server.ts runs it: both stores on the process's pool, the
 * contact configuration, and one close hook that drains notifications
 * still being sent before it destroys the pool (design.md §4). In one
 * place, so tests run the same composition without starting a process.
 * The real Cloudflare, Resend and Telegram URLs and 5 s timeouts are the
 * defaults. Expired contact messages are deleted from when the app is ready,
 * and that stops first on close (add-contact-retention design.md §3).
 */
export function createServerApp(config: Config, db: Kysely<Database>, options: ServerAppOptions = {}): App {
  const contactStore = createPostgresContactStore(db);
  const app = buildApp({
    logger: options.logger === undefined ? loggerOptions(config.mode, config.logLevel) : options.logger,
    store: createPostgresPostStore(db),
    // In every mode: the studio and a rebinding page both reach 127.0.0.1.
    hostCheck: true,
    auth: {
      store: createPostgresAuthStore(db),
      ...(config.signIn && config.contact.email
        ? { signIn: { ...config.signIn, email: { apiKey: config.contact.email.apiKey, from: config.contact.email.from } } }
        : {}),
      // The sign-in email goes through Resend too: tests point both at the fake.
      ...(options.urls?.resend === undefined ? {} : { urls: { resend: options.urls.resend } }),
    },
    contact: {
      store: contactStore,
      config: config.contact,
      ...(options.urls ? { urls: options.urls } : {}),
    },
  });
  let cleanup: Cleanup | undefined;
  app.addHook('onReady', (done) => {
    cleanup = startContactCleanup({
      store: contactStore,
      log: app.log,
      ...(options.cleanupIntervalMs === undefined ? {} : { intervalMs: options.cleanupIntervalMs }),
    });
    done();
  });
  closeDatabaseOnClose(app, db, {
    before: async () => {
      await cleanup?.stop();
      await app.drainNotifications();
    },
  });
  return app;
}
