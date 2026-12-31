import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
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
