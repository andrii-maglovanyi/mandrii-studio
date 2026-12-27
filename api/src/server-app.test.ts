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
