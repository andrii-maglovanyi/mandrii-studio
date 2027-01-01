import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import type { AuthStore } from './store.js';
import { createPostgresAuthStore } from './postgres-store.js';
import { hashToken, newToken } from './tokens.js';

// specs/owner-auth "Owner routes need a session", "A failed session check is
// a server error": the real check, the store on the test database.

beforeEach(resetDatabase);

const authStore = createPostgresAuthStore(testDatabase());
const appWith = (store: AuthStore = authStore) => buildApp({ store: testStore(), auth: { store } });

/** A session the owner signed in with, through a link, as the API makes it. */
async function signedIn(): Promise<string> {
  const link = newToken();
  const token = newToken();
  await authStore.makeLink(hashToken(link));
  await authStore.useLink(hashToken(link), hashToken(token));
  return token;
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('the session check on /studio', () => {
  it('answers 401 with WWW-Authenticate: Bearer and a problem without a header, reading no posts', async () => {
    const app = appWith();
    const res = await app.inject({ method: 'GET', url: '/studio/posts' });
    expect(res.statusCode).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ status: 401, title: 'Unauthorized', detail: 'Sign in to use this route.' });
  });

  it.each([
    ['Basic', 'Basic abc'],
    ['a 42-character token', `Bearer ${'a'.repeat(42)}`],
    ['Bearer alone', 'Bearer'],
    ['two tokens', `Bearer ${'a'.repeat(43)} ${'b'.repeat(43)}`],
  ])('treats %s as no token', async (_name, authorization) => {
    const res = await appWith().inject({ method: 'GET', url: '/studio/posts', headers: { authorization } });
    expect(res.statusCode).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('answers an unknown or ended token with error="invalid_token", leaving the post in place', async () => {
    const app = appWith();
    const token = await signedIn();
    const created = await app.inject({ method: 'POST', url: '/studio/posts', headers: bearer(token), payload: { title: 'Keep', slug: 'keep', body: '' } });
    expect(created.statusCode).toBe(201);
    await authStore.endSession(hashToken(token));

    const res = await app.inject({ method: 'DELETE', url: `/studio/posts/${created.json<{ id: string }>().id}`, headers: bearer(token) });
    expect(res.statusCode).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
    const rows = await testDatabase().selectFrom('posts').select('slug').execute();
    expect(rows).toEqual([{ slug: 'keep' }]);
  });

  it('answers 401, not 400, to an invalid body without a session', async () => {
    const res = await appWith().inject({ method: 'POST', url: '/studio/posts', payload: { slug: 'Bad Slug' } });
    expect(res.statusCode).toBe(401);
  });

  it('accepts a valid session, with Bearer in any case', async () => {
    const app = appWith();
    const token = await signedIn();
    expect((await app.inject({ method: 'GET', url: '/studio/posts', headers: bearer(token) })).statusCode).toBe(200);
    const lower = await app.inject({ method: 'GET', url: '/studio/posts', headers: { authorization: `bearer ${token}` } });
    expect(lower.statusCode).toBe(200);
  });

  it('needs no session for the public routes and health', async () => {
    const app = appWith();
    expect((await app.inject({ method: 'GET', url: '/posts' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
  });

  it('answers a failing store with a server error, not 401', async () => {
    const failing: AuthStore = { ...authStore, checkSession: () => Promise.reject(new Error('database down')) };
    const res = await appWith(failing).inject({ method: 'GET', url: '/studio/posts', headers: bearer(newToken()) });
    expect(res.statusCode).toBe(500);
  });
});
