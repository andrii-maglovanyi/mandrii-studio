import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { hangTimeoutMs, useFakeServices } from '../testing/contact-app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import type { AuthOptions } from './options.js';
import { createPostgresAuthStore } from './postgres-store.js';
import { hashToken, newToken } from './tokens.js';

// specs/owner-auth: the auth routes on the real store.

beforeEach(resetDatabase);

const db = testDatabase();
const authStore = createPostgresAuthStore(db);
const appWith = () => buildApp({ store: testStore(), auth: { store: authStore } });

/** A link as the email would carry it: the token, with its hash stored. */
async function freshLink(): Promise<string> {
  const token = newToken();
  await authStore.makeLink(hashToken(token));
  return token;
}

const useLink = (app: ReturnType<typeof appWith>, token: unknown) =>
  app.inject({ method: 'POST', url: '/auth/sessions', payload: { token } });

describe('POST /auth/sessions', () => {
  it('makes a session that works, ends 30 days on, and is not cached', async () => {
    const app = appWith();
    const res = await useLink(app, await freshLink());
    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json<{ token: string; expiresAt: string }>();
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const { rows } = await sql<{ end: Date }>`SELECT now() + interval '720 hours' AS end`.execute(db);
    expect(Math.abs(Date.parse(body.expiresAt) - rows[0]!.end.getTime())).toBeLessThan(5_000);

    const studio = await app.inject({ method: 'GET', url: '/studio/posts', headers: { authorization: `Bearer ${body.token}` } });
    expect(studio.statusCode).toBe(200);
  });

  it('answers an unknown, a used and an expired link with one and the same problem', async () => {
    const app = appWith();
    const used = await freshLink();
    expect((await useLink(app, used)).statusCode).toBe(201);
    const expired = await freshLink();
    await sql`UPDATE sign_in_links SET expires_at = now() - interval '1 second' WHERE token_hash = ${hashToken(expired)}`.execute(db);

    const bodies = [];
    for (const token of [newToken(), used, expired]) {
      const res = await useLink(app, token);
      expect(res.statusCode).toBe(400);
      const { type, title, status, detail } = res.json<Record<string, unknown>>();
      bodies.push({ type, title, status, detail });
    }
    expect(bodies[0]).toEqual({ type: 'about:blank', title: 'Bad Request', status: 400, detail: 'This sign-in link is invalid, used or expired.' });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
    expect(await db.selectFrom('owner_sessions').select('id').execute()).toHaveLength(1);
  });

  it.each([
    ['missing', undefined],
    ['42 characters', 'a'.repeat(42)],
    ['with a plus sign', `${'a'.repeat(42)}+`],
  ])('names the token when it is %s', async (_name, token) => {
    const res = await useLink(appWith(), token);
    expect(res.statusCode).toBe(400);
    expect(res.json<{ errors: { field: string }[] }>().errors.map((error) => error.field)).toEqual(['token']);
  });

  it('refuses a body over 1 KiB', async () => {
    const res = await appWith().inject({
      method: 'POST',
      url: '/auth/sessions',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ token: 'a'.repeat(1100) }),
    });
    expect(res.statusCode).toBe(413);
  });
});

describe('DELETE /auth/session', () => {
  async function signedIn(app: ReturnType<typeof appWith>): Promise<string> {
    return (await useLink(app, await freshLink())).json<{ token: string }>().token;
  }
  const signOut = (app: ReturnType<typeof appWith>, token: string) =>
    app.inject({ method: 'DELETE', url: '/auth/session', headers: { authorization: `Bearer ${token}` } });

  it('ends the session: 204, then 401 for that token', async () => {
    const app = appWith();
    const token = await signedIn(app);
    const res = await signOut(app, token);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    const after = await app.inject({ method: 'GET', url: '/studio/posts', headers: { authorization: `Bearer ${token}` } });
    expect(after.statusCode).toBe(401);
  });

  it('leaves another session valid', async () => {
    const app = appWith();
    const laptop = await signedIn(app);
    const phone = await signedIn(app);
    await signOut(app, laptop);
    const res = await app.inject({ method: 'GET', url: '/studio/posts', headers: { authorization: `Bearer ${phone}` } });
    expect(res.statusCode).toBe(200);
  });

  it('answers an ended token or no header with 401', async () => {
    const app = appWith();
    const token = await signedIn(app);
    await signOut(app, token);
    const again = await signOut(app, token);
    expect(again.statusCode).toBe(401);
    expect(again.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
    const none = await app.inject({ method: 'DELETE', url: '/auth/session' });
    expect(none.statusCode).toBe(401);
    expect(none.headers['www-authenticate']).toBe('Bearer');
  });
});

describe('POST /auth/sign-in-links', () => {
  const fake = useFakeServices();
  const signIn = {
    ownerEmail: 'owner@example.com',
    studioUrl: 'https://macbook-pro.local:3002',
    email: { apiKey: 'resend-key', from: 'Mandrii Studio <contact@mandrii.com>' },
  };
  const linkApp = (overrides: Partial<AuthOptions> = {}) =>
    buildApp({
      store: testStore(),
      auth: { store: authStore, signIn, urls: { resend: fake().urls.resend }, emailTimeoutMs: 2_000, ...overrides },
    });
  const request = (app: ReturnType<typeof linkApp>, email: unknown, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url: '/auth/sign-in-links', payload: { email }, headers });
  type SentEmail = { from: string; to: string[]; subject: string; text: string };
  const sent = () => fake().email.requests.map((r) => r.body as SentEmail);

  it("emails the owner a link that works once, for the owner's address in any case", async () => {
    const app = linkApp();
    const res = await request(app, 'Owner@Example.com');
    expect(res.statusCode).toBe(202);
    expect(res.body).toBe('');
    const [email] = sent();
    expect(email).toMatchObject({ from: 'Mandrii Studio <contact@mandrii.com>', to: ['owner@example.com'], subject: 'Sign in to Mandrii Studio' });
    expect(fake().email.requests[0]?.headers.authorization).toBe('Bearer resend-key');
    const lines = email!.text.split('\n');
    const link = lines.find((line) => line.startsWith('https://'));
    expect(link).toMatch(/^https:\/\/macbook-pro\.local:3002\/sign-in\/link#[A-Za-z0-9_-]{43}$/);
    expect(email!.text).toContain('15 minutes');
    expect(email!.text).toContain("If you didn't ask to sign in, you can ignore this email.");
    const token = link!.split('#')[1];
    expect((await useLink(app, token)).statusCode).toBe(201);
    expect((await useLink(app, token)).statusCode).toBe(400);
  });

  it('sends nothing to another address, with the same answer', async () => {
    const res = await request(linkApp(), 'someone@example.com');
    expect(res.statusCode).toBe(202);
    expect(res.body).toBe('');
    expect(sent()).toEqual([]);
  });

  it.each([['owner'], ['a'.repeat(243) + '@example.com']])('names email %j as invalid', async (email) => {
    const res = await request(linkApp(), email);
    expect(res.statusCode).toBe(400);
    expect(res.json<{ errors: { field: string }[] }>().errors.map((error) => error.field)).toEqual(['email']);
    expect(sent()).toEqual([]);
  });

  it('answers 503 when Resend fails, and the link it made never works', async () => {
    fake().email.respond({ status: 500, json: { message: 'down' } });
    const app = linkApp();
    const res = await request(app, 'owner@example.com');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ detail: "The sign-in email couldn't be sent. Try again later." });
    expect(await db.selectFrom('sign_in_links').select('token_hash').execute()).toEqual([]);
  });

  it('answers 503 when Resend does not answer in time', async () => {
    fake().email.respond('hang');
    const res = await request(linkApp({ emailTimeoutMs: hangTimeoutMs }), 'owner@example.com');
    expect(res.statusCode).toBe(503);
    expect(await db.selectFrom('sign_in_links').select('token_hash').execute()).toEqual([]);
  });

  it('answers 503 for every address when sign-in by email is not set up, sending nothing', async () => {
    const app = buildApp({ store: testStore(), auth: { store: authStore, urls: { resend: fake().urls.resend } } });
    for (const email of ['owner@example.com', 'someone@example.com']) {
      const res = await request(app, email);
      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ detail: 'Sign-in by email is not set up.' });
    }
    expect(sent()).toEqual([]);
  });

  // specs/api-lifecycle "Host header ignored": a local Host, as the running API accepts; and a
  // foreign one, which only an app without the host check lets through.
  it.each(['127.0.0.1:3000', 'evil.example'])('builds the link from STUDIO_URL, never from Host %j', async (host) => {
    await request(linkApp(), 'owner@example.com', { host });
    expect(sent()[0]?.text).toContain('https://macbook-pro.local:3002/sign-in/link#');
    expect(sent()[0]?.text).not.toContain(host);
  });

  it("during an outage, tells the owner's address apart (accepted: it isn't secret)", async () => {
    fake().email.respond({ status: 500, json: {} });
    const app = linkApp();
    expect((await request(app, 'owner@example.com')).statusCode).toBe(503);
    expect((await request(app, 'someone@example.com')).statusCode).toBe(202);
  });

  it('sends no email for a cross-site form post as text/plain', async () => {
    const res = await linkApp().inject({
      method: 'POST',
      url: '/auth/sign-in-links',
      headers: { 'content-type': 'text/plain' },
      payload: 'email=owner@example.com',
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    expect(sent()).toEqual([]);
  });
});
