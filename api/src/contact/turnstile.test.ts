import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from '../config.js';
import { captureLogs } from '../testing/capture-logs.js';
import { alwaysPassSecret, contactApp, fullContactConfig, hangTimeoutMs, storedMessages, useFakeServices, validContact } from '../testing/contact-app.js';
import { resetDatabase } from '../testing/database.js';
import { verifyTurnstile } from './turnstile.js';

beforeEach(resetDatabase);

/** Leaves out the startup warning about the test secret (startup.test.ts covers it). */
const withoutStartup = (lines: Record<string, unknown>[]) => lines.filter((line) => line.service !== undefined);
const fake = useFakeServices();

const send = (app: ReturnType<typeof contactApp>, payload: object = validContact) =>
  app.inject({ method: 'POST', url: '/contact', payload, remoteAddress: '203.0.113.7' });

// specs/contact-form "Human check with Turnstile" and "Turnstile can't check".
describe('POST /contact Turnstile check', () => {
  it('sends the secret, the token and the client address to siteverify', async () => {
    const res = await send(contactApp(fake()));

    expect(res.statusCode).toBe(202);
    expect(fake().siteverify.requests).toMatchObject([
      { body: { secret: alwaysPassSecret, response: 'token', remoteip: '203.0.113.7' } },
    ]);
  });

  it('uses the published always-pass secret by default in development', async () => {
    const result = readConfig({ DATABASE_URL: 'postgres://u:p@127.0.0.1/db' });
    if (!result.ok) throw new Error('expected a valid configuration');

    await send(contactApp(fake(), { config: result.config.contact }));

    expect(fake().siteverify.requests).toMatchObject([{ body: { secret: '1x0000000000000000000000000000000AA' } }]);
  });

  it.each(['invalid-input-response', 'timeout-or-duplicate', 'missing-input-response'])(
    'answers 400 naming turnstileToken for %s, storing nothing',
    async (code) => {
      fake().siteverify.respond({ status: 200, json: { success: false, 'error-codes': [code] } });

      const res = await send(contactApp(fake()));

      expect(res.statusCode).toBe(400);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(res.json<{ errors: { field: string }[] }>().errors.map((e) => e.field)).toEqual(['turnstileToken']);
      expect(await storedMessages()).toEqual([]);
    },
  );

  it.each(['invalid-input-secret', 'missing-input-secret', 'bad-request', 'internal-error'])(
    'answers 503 for %s and logs one error line with the codes, storing nothing',
    async (code) => {
      const { logger, errorLines } = captureLogs();
      fake().siteverify.respond({ status: 200, json: { success: false, 'error-codes': [code] } });

      const res = await send(contactApp(fake(), {}, logger));

      expect(res.statusCode).toBe(503);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(res.json()).toMatchObject({ status: 503 });
      expect(errorLines()).toMatchObject([{ service: 'turnstile', errorCodes: [code] }]);
      expect(await storedMessages()).toEqual([]);
    },
  );

  it('answers 503 when a token code comes with a secret code', async () => {
    fake().siteverify.respond({ status: 200, json: { success: false, 'error-codes': ['invalid-input-response', 'invalid-input-secret'] } });

    expect((await send(contactApp(fake()))).statusCode).toBe(503);
  });

  it.each([
    ['a 500', { status: 500, json: { success: true } }, 'http-500'],
    ['hanging', 'hang', 'timeout'],
    ['a non-JSON 200', { status: 200, text: '<html>oops</html>' }, 'invalid-response'],
    ['a 200 without a boolean success', { status: 200, json: { success: 'true' } }, 'invalid-response'],
    ['a 200 that is JSON null', { status: 200, json: null }, 'invalid-response'],
  ] as const)('answers 503 for %s, logs a warn line and stores nothing', async (_what, answer, outcome) => {
    const { logger, warnLines: allWarnLines } = captureLogs();
    const warnLines = () => withoutStartup(allWarnLines());
    fake().siteverify.respond(answer);

    // Only the hanging case waits for the timeout.
    const res = await send(contactApp(fake(), { turnstileTimeoutMs: hangTimeoutMs }, logger));

    expect(res.statusCode).toBe(503);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(warnLines()).toMatchObject([{ level: 40, service: 'turnstile', outcome }]);
    expect(await storedMessages()).toEqual([]);
  });

  it('answers 503 when siteverify is unreachable', async () => {
    const { logger, warnLines: allWarnLines } = captureLogs();
    const warnLines = () => withoutStartup(allWarnLines());
    const urls = { ...fake().urls, turnstile: 'http://127.0.0.1:1' };

    const res = await send(contactApp(fake(), { urls }, logger));

    expect(res.statusCode).toBe(503);
    expect(warnLines()).toMatchObject([{ service: 'turnstile', outcome: 'network' }]);
  });

  it.each([
    ['a rejected token', { status: 200, json: { success: false, 'error-codes': ['invalid-input-response'] } }, 400],
    ['a wrong secret', { status: 200, json: { success: false, 'error-codes': ['invalid-input-secret'] } }, 503],
    ['an outage', { status: 502, text: 'bad gateway' }, 503],
  ] as const)('notifies no one after %s', async (_what, answer, status) => {
    fake().siteverify.respond(answer);
    const app = contactApp(fake(), { config: fullContactConfig });

    const res = await send(app);
    await app.drainNotifications();

    expect(res.statusCode).toBe(status);
    expect(fake().email.requests).toEqual([]);
    expect(fake().telegram.requests).toEqual([]);
  });

  it('never calls siteverify for an invalid body', async () => {
    const res = await send(contactApp(fake()), { ...validContact, name: '   ' });

    expect(res.statusCode).toBe(400);
    expect(fake().siteverify.requests).toEqual([]);
  });
});

describe('verifyTurnstile', () => {
  it('waits 5000 ms by default', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      await verifyTurnstile({ url: fake().urls.turnstile, secret: 's' }, 'token', '127.0.0.1');
      expect(timeout).toHaveBeenCalledWith(5000);
    } finally {
      timeout.mockRestore();
    }
  });
});
