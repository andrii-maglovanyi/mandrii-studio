import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { captureLogs } from '../testing/capture-logs.js';
import { useFakeServices } from '../testing/contact-app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import { createPostgresAuthStore } from './postgres-store.js';
import { newToken } from './tokens.js';

// specs/api-logging "Sign-in secrets never reach the logs" (add-owner-login).

beforeEach(resetDatabase);
const fake = useFakeServices();
const authStore = createPostgresAuthStore(testDatabase());

// A recognisable owner address.
const owner = 'secret-owner@example.com';

function logged() {
  // trace, so a secret on any level counts.
  const { logger, lines } = captureLogs('trace');
  const app = buildApp({
    logger,
    store: testStore(),
    auth: {
      store: authStore,
      signIn: { ownerEmail: owner, studioUrl: 'https://studio.example', email: { apiKey: 'key', from: 'contact@mandrii.com' } },
      urls: { resend: fake().urls.resend },
      emailTimeoutMs: 2_000,
    },
  });
  const text = () => lines.map((line) => JSON.stringify(line));
  return { app, lines, text };
}

/** The link the fake Resend received, and its token. */
function sentLink(): { link: string; token: string } {
  const body = fake().email.requests.at(-1)?.body as { text: string } | undefined;
  const link = body?.text.split('\n').find((line) => line.startsWith('https://'));
  if (!link) throw new Error('no sign-in email was sent');
  return { link, token: link.split('#')[1]! };
}

function expectAbsent(lines: string[], values: string[]) {
  // Something was logged, so an empty search means something.
  expect(lines.length).toBeGreaterThan(0);
  for (const value of values) expect(lines.filter((line) => line.toLowerCase().includes(value.toLowerCase()))).toEqual([]);
}

describe('sign-in logs', () => {
  it('hold no link token, session token or address when a link is requested and used', async () => {
    const { app, text } = logged();
    const requested = await app.inject({ method: 'POST', url: '/auth/sign-in-links', payload: { email: owner.toUpperCase() } });
    expect(requested.statusCode).toBe(202);
    const { link, token } = sentLink();
    const session = await app.inject({ method: 'POST', url: '/auth/sessions', payload: { token } });
    expect(session.statusCode).toBe(201);
    const sessionToken = session.json<{ token: string }>().token;
    const studio = await app.inject({ method: 'GET', url: '/studio/posts', headers: { authorization: `Bearer ${sessionToken}` } });
    expect(studio.statusCode).toBe(200);
    // The used link again, and a 400 whose body holds the address and the token.
    expect((await app.inject({ method: 'POST', url: '/auth/sessions', payload: { token } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/auth/sign-in-links', payload: { email: owner, extra: token } })).statusCode).toBe(400);
    const signedOut = await app.inject({ method: 'DELETE', url: '/auth/session', headers: { authorization: `Bearer ${sessionToken}` } });
    expect(signedOut.statusCode).toBe(204);
    await app.close();
    expectAbsent(text(), [link, token, sessionToken, owner]);
  });

  it('hold no link or address when the sign-in email fails, and say which service and why', async () => {
    fake().email.respond({ status: 500, json: { message: `down for ${owner}` } });
    const { app, lines, text } = logged();
    const res = await app.inject({ method: 'POST', url: '/auth/sign-in-links', payload: { email: owner } });
    expect(res.statusCode).toBe(503);
    await app.close();
    const { link, token } = sentLink();
    const warnings = lines.filter((line) => line.level === 40);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ service: 'email' });
    expect(typeof warnings[0]?.outcome).toBe('string');
    expectAbsent(text(), [link, token, owner]);
  });

  it('hold no refused bearer token', async () => {
    const { app, text } = logged();
    const unknown = newToken();
    const res = await app.inject({ method: 'GET', url: '/studio/posts', headers: { authorization: `Bearer ${unknown}` } });
    expect(res.statusCode).toBe(401);
    await app.close();
    expectAbsent(text(), [unknown]);
  });
});
