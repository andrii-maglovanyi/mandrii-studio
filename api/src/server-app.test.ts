import { EventEmitter } from 'node:events';
import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { readConfig } from './config.js';
import { createServerApp } from './server-app.js';
import { handleShutdown } from './shutdown.js';
import { captureLogs } from './testing/capture-logs.js';
import { storedMessages, useFakeServices, validContact } from './testing/contact-app.js';
import { resetDatabase, separateTestDatabase, testDatabaseUrl } from './testing/database.js';
import { waitFor } from './testing/wait-for.js';

beforeEach(resetDatabase);
const fake = useFakeServices();

/** The configuration server.ts would read, with both notifications on and fake values. */
function config() {
  const result = readConfig({
    DATABASE_URL: testDatabaseUrl(),
    TURNSTILE_SECRET_KEY: '0x4AAAAAAAcomposition-secret',
    RESEND_API_KEY: 'composition-resend-key',
    CONTACT_EMAIL_FROM: 'contact@mandrii.com',
    CONTACT_EMAIL_TO: 'owner@example.com',
    TELEGRAM_BOT_TOKEN: '424242:composition-token',
    TELEGRAM_CHAT_ID: '987654',
  });
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.config;
}

// The exact composition server.ts uses: its stores, its configuration and
// its close hook. Only the service URLs and the logger are test values.
describe('createServerApp', () => {
  it('checks sessions on /studio: no token gets 401', async () => {
    const db = separateTestDatabase({});
    const app = createServerApp(config(), db, { urls: fake().urls, logger: false });
    const res = await app.inject({ method: 'GET', url: '/studio/posts' });
    expect(res.statusCode).toBe(401);
    await app.close();
  });

  // Code review (2027-01-01): the only test of how server.ts passes the sign-in settings on.
  it('emails the owner a sign-in link from OWNER_EMAIL, STUDIO_URL and the contact form’s Resend key and sender', async () => {
    const withSignIn = readConfig({
      DATABASE_URL: testDatabaseUrl(),
      RESEND_API_KEY: 'composition-resend-key',
      CONTACT_EMAIL_FROM: 'contact@mandrii.com',
      CONTACT_EMAIL_TO: 'owner@example.com',
      OWNER_EMAIL: 'Owner@Example.com',
      STUDIO_URL: 'https://studio.example',
    });
    if (!withSignIn.ok) throw new Error(withSignIn.errors.join('\n'));
    const app = createServerApp(withSignIn.config, separateTestDatabase({}), { urls: fake().urls, logger: false });

    const res = await app.inject({ method: 'POST', url: '/auth/sign-in-links', payload: { email: 'owner@example.com' }, headers: { host: '127.0.0.1:3000' } });

    expect(res.statusCode).toBe(202);
    expect(fake().email.requests).toHaveLength(1);
    const [sent] = fake().email.requests;
    expect(sent?.headers.authorization).toBe('Bearer composition-resend-key');
    expect(sent?.body).toMatchObject({ from: 'contact@mandrii.com', to: ['Owner@Example.com'] });
    expect(JSON.stringify(sent?.body)).toContain('https://studio.example/sign-in/link#');
    await app.close();
  });

  it('stores a message, verifies it with the configured secret and records both notifications', async () => {
    const db = separateTestDatabase({});
    const app = createServerApp(config(), db, { urls: fake().urls, logger: false });

    const res = await app.inject({ method: 'POST', url: '/contact', payload: validContact });
    await app.drainNotifications();

    expect(res.statusCode).toBe(202);
    expect(fake().siteverify.requests).toMatchObject([{ body: { secret: '0x4AAAAAAAcomposition-secret' } }]);
    expect(fake().email.requests).toMatchObject([{ body: { to: ['owner@example.com'] } }]);
    expect(fake().telegram.requests).toMatchObject([{ path: '/bot424242:composition-token/sendMessage' }]);
    const [row] = await storedMessages();
    expect(row?.emailed_at).toBeInstanceOf(Date);
    expect(row?.telegram_sent_at).toBeInstanceOf(Date);

    await app.close();
    await expect(sql`SELECT 1`.execute(db)).rejects.toThrow();
  });

  it('lets an email in progress record its time before the pool closes on SIGTERM, then exits 0', async () => {
    const { logger, lines } = captureLogs();
    fake().email.respond({ status: 200, json: { id: 'sent-late' }, delayMs: 1_000 });
    const app = createServerApp(config(), separateTestDatabase({}), { urls: fake().urls, logger });
    const signals = new EventEmitter();
    let exitCode: number | undefined;
    handleShutdown(app, { signals, exit: (code) => (exitCode = code) });

    expect((await app.inject({ method: 'POST', url: '/contact', payload: validContact })).statusCode).toBe(202);
    await waitFor(() => fake().email.requests.length === 1, 'the email to be on its way');
    signals.emit('SIGTERM');
    await waitFor(() => exitCode !== undefined, 'the process to exit', 4_000);

    expect(exitCode).toBe(0);
    const [row] = await storedMessages();
    expect(row?.emailed_at).toBeInstanceOf(Date);
    expect(lines.filter((line) => line.outcome === 'record-failed')).toEqual([]);
  });
});

/** Polls `read` until it returns `want` or 3 s pass; resolves with the last value read. */
async function eventually<T>(read: () => Promise<T>, want: T): Promise<T> {
  const deadline = Date.now() + 3_000;
  let value = await read();
  while (value !== want && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    value = await read();
  }
  return value;
}

describe('createServerApp contact cleanup', () => {
  const messageCount = async () => (await storedMessages()).length;

  it('deletes an expired message once the app is ready, and keeps one not yet expired', async () => {
    const db = separateTestDatabase({});
    await db
      .insertInto('contact_messages')
      .values([
        { name: 'Old', email: 'old@example.com', message: 'Hi', delete_after: sql<Date>`now() - interval '1 minute'` },
        { name: 'New', email: 'new@example.com', message: 'Hi' },
      ])
      .execute();
    const app = createServerApp(config(), db, { urls: fake().urls, logger: false });

    await app.ready();

    expect(await eventually(messageCount, 1)).toBe(1);
    expect((await storedMessages())[0]?.name).toBe('New');
    await app.close();
  });

  it('stops before the pool closes: no run fails after close', async () => {
    const { logger, errorLines } = captureLogs();
    const app = createServerApp(config(), separateTestDatabase({}), { urls: fake().urls, logger, cleanupIntervalMs: 20 });
    await app.ready();

    await app.close();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(errorLines()).toEqual([]);
  });
});
