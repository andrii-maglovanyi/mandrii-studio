import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/database.js';
import { captureLogs } from '../testing/capture-logs.js';
import { contactApp, fullContactConfig, hangTimeoutMs, storedMessages, useFakeServices, validContact } from '../testing/contact-app.js';
import { resetDatabase, testDatabase } from '../testing/database.js';
import { waitFor } from '../testing/wait-for.js';
import { createPostgresContactStore } from './postgres-store.js';

beforeEach(resetDatabase);

/** Leaves out the startup warning about the test secret (startup.test.ts covers it). */
const withoutStartup = (lines: Record<string, unknown>[]) => lines.filter((line) => line.service !== undefined);
const fake = useFakeServices();

type App = ReturnType<typeof contactApp>;
const send = (app: App) => app.inject({ method: 'POST', url: '/contact', payload: validContact });
const notifying = (logger?: object) => contactApp(fake(), { config: fullContactConfig }, logger);

// specs/contact-notifications "Owner is notified after the message is stored"
// and "A failed notification never fails the form".
describe('notifications', () => {
  it('sends one email and one Telegram message and records both times', async () => {
    const app = notifying();

    expect((await send(app)).statusCode).toBe(202);
    await app.drainNotifications();

    expect(fake().email.requests).toHaveLength(1);
    expect(fake().telegram.requests).toHaveLength(1);
    const [row] = await storedMessages();
    expect(row?.emailed_at).toBeInstanceOf(Date);
    expect(row?.telegram_sent_at).toBeInstanceOf(Date);
  });

  it('answers 202 while both services hang', async () => {
    fake().email.respond('hang');
    fake().telegram.respond('hang');
    const app = contactApp(fake(), { config: fullContactConfig, notificationTimeoutMs: 2_000 });

    const res = await send(app);

    expect(res.statusCode).toBe(202);
    // Both calls are in flight: the response didn't wait for them.
    await waitFor(() => fake().email.requests.length === 1 && fake().telegram.requests.length === 1, 'both calls to start');
    const [row] = await storedMessages();
    expect(row).toMatchObject({ emailed_at: null, telegram_sent_at: null });
    await fake().close();
    await app.drainNotifications();
  });

  it('leaves telegram_sent_at empty when Telegram hangs, logging timeout, and still records the email', async () => {
    const { logger, warnLines: allWarnLines } = captureLogs();
    const warnLines = () => withoutStartup(allWarnLines());
    fake().telegram.respond('hang');
    const app = contactApp(fake(), { config: fullContactConfig, notificationTimeoutMs: hangTimeoutMs }, logger);

    await send(app);
    await app.drainNotifications();

    const [row] = await storedMessages();
    expect(row?.telegram_sent_at).toBeNull();
    expect(row?.emailed_at).toBeInstanceOf(Date);
    expect(warnLines()).toMatchObject([{ level: 40, service: 'telegram', outcome: 'timeout' }]);
  });

  it('leaves emailed_at empty when Resend answers 500, logging one warn line, and still records Telegram', async () => {
    const { logger, warnLines: allWarnLines } = captureLogs();
    const warnLines = () => withoutStartup(allWarnLines());
    fake().email.respond({ status: 500, json: { message: 'boom' } });
    const app = notifying(logger);

    expect((await send(app)).statusCode).toBe(202);
    await app.drainNotifications();

    const [row] = await storedMessages();
    expect(row?.emailed_at).toBeNull();
    expect(row?.telegram_sent_at).toBeInstanceOf(Date);
    expect(warnLines()).toEqual([expect.objectContaining({ level: 40, service: 'email', outcome: 'http-500' })]);
  });

  it('sends nothing for a message whose insert failed', async () => {
    const broken = createDatabase('postgres://mandrii:pw@127.0.0.1:1/mandrii_test');
    const app = contactApp(fake(), { config: fullContactConfig, store: createPostgresContactStore(broken) });

    const res = await send(app);
    await app.drainNotifications();
    await broken.destroy();

    expect(res.statusCode).toBe(500);
    expect(fake().email.requests).toEqual([]);
    expect(fake().telegram.requests).toEqual([]);
  });

  it('logs record-failed with only the error code when a time cannot be recorded, and keeps running', async () => {
    const { logger, warnLines: allWarnLines } = captureLogs();
    const warnLines = () => withoutStartup(allWarnLines());
    const real = createPostgresContactStore(testDatabase());
    const failing = Object.assign(new Error('connection lost while updating ann@example.com'), { code: '57P01' });
    const store = { create: (message: Parameters<typeof real.create>[0]) => real.create(message), markSent: () => Promise.reject(failing) };
    const app = contactApp(fake(), { config: fullContactConfig, store }, logger);

    expect((await send(app)).statusCode).toBe(202);
    await app.drainNotifications();

    expect(warnLines().map((line) => ({ service: line.service, outcome: line.outcome, code: line.code }))).toEqual(
      expect.arrayContaining([
        { service: 'email', outcome: 'record-failed', code: '57P01' },
        { service: 'telegram', outcome: 'record-failed', code: '57P01' },
      ]),
    );
    expect(JSON.stringify(warnLines())).not.toContain('ann@example.com');
  });

  it('resolves drainNotifications at once when nothing is pending', async () => {
    await expect(notifying().drainNotifications()).resolves.toBeUndefined();
  });
});

describe('the contact store', () => {
  it('keeps the first recorded time when a notification is marked sent again', async () => {
    const store = createPostgresContactStore(testDatabase());
    const { id } = await store.create({ name: 'Ann', email: 'ann@example.com', message: 'Hi' });

    await store.markSent(id, 'email');
    const [first] = await storedMessages();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await store.markSent(id, 'email');
    const [second] = await storedMessages();

    expect(first?.emailed_at).toBeInstanceOf(Date);
    expect(second?.emailed_at).toEqual(first?.emailed_at);
    expect(second?.telegram_sent_at).toBeNull();
  });
});

// specs/contact-notifications "What counts as sent".
describe('what counts as sent', () => {
  it.each([
    ['{}', { status: 200, json: {} }],
    ['an empty id', { status: 200, json: { id: '' } }],
    ['a numeric id', { status: 200, json: { id: 7 } }],
    ['a body that is not JSON', { status: 200, text: 'ok' }],
  ] as const)('leaves emailed_at empty when Resend answers 200 with %s', async (_what, answer) => {
    const { logger, warnLines: allWarnLines } = captureLogs();
    const warnLines = () => withoutStartup(allWarnLines());
    fake().email.respond(answer);
    const app = notifying(logger);

    await send(app);
    await app.drainNotifications();

    const [row] = await storedMessages();
    expect(row?.emailed_at).toBeNull();
    expect(row?.telegram_sent_at).toBeInstanceOf(Date);
    expect(warnLines()).toMatchObject([{ service: 'email', outcome: 'invalid-response' }]);
  });

  it.each([
    ['{"ok": false}', { status: 200, json: { ok: false, description: 'Bad Request: chat not found' } }],
    ['{}', { status: 200, json: {} }],
    ['ok as a string', { status: 200, json: { ok: 'true' } }],
    ['a body that is not JSON', { status: 200, text: 'ok' }],
  ] as const)('leaves telegram_sent_at empty when Telegram answers 200 with %s', async (_what, answer) => {
    const { logger, warnLines: allWarnLines } = captureLogs();
    const warnLines = () => withoutStartup(allWarnLines());
    fake().telegram.respond(answer);
    const app = notifying(logger);

    await send(app);
    await app.drainNotifications();

    const [row] = await storedMessages();
    expect(row?.telegram_sent_at).toBeNull();
    expect(row?.emailed_at).toBeInstanceOf(Date);
    expect(warnLines()).toMatchObject([{ service: 'telegram', outcome: 'invalid-response' }]);
  });

  it('logs outcome network when a service cannot be reached', async () => {
    const { logger, warnLines: allWarnLines } = captureLogs();
    const warnLines = () => withoutStartup(allWarnLines());
    const app = contactApp(fake(), { config: fullContactConfig, urls: { ...fake().urls, telegram: 'http://127.0.0.1:1' } }, logger);

    await send(app);
    await app.drainNotifications();

    const [row] = await storedMessages();
    expect(row?.telegram_sent_at).toBeNull();
    expect(warnLines()).toMatchObject([{ service: 'telegram', outcome: 'network' }]);
  });
});
