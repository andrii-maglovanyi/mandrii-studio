import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { contactOptions, useFakeServices, validContact } from '../testing/contact-app.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import type { AuthOptions } from './options.js';
import { createPostgresAuthStore } from './postgres-store.js';
import { hashToken, newToken } from './tokens.js';

// specs/owner-auth "Sign-in emails are rate limited", with the contact form's
// own limiter registered beside it (design.md §6).

beforeEach(resetDatabase);
const fake = useFakeServices();
const authStore = createPostgresAuthStore(testDatabase());

const appWith = (overrides: Partial<AuthOptions> = {}) =>
  buildApp({
    store: testStore(),
    contact: contactOptions(fake()),
    auth: {
      store: authStore,
      signIn: { ownerEmail: 'owner@example.com', studioUrl: 'https://studio.example', email: { apiKey: 'key', from: 'contact@mandrii.com' } },
      urls: { resend: fake().urls.resend },
      ...overrides,
    },
  });
type App = ReturnType<typeof appWith>;
const request = (app: App, email: string, remoteAddress = '127.0.0.1') =>
  app.inject({ method: 'POST', url: '/auth/sign-in-links', payload: { email }, remoteAddress });

describe('the sign-in email limit', () => {
  it("answers the sixth request for the owner's address with its own 429, and sends no sixth email", async () => {
    const app = appWith();
    for (let i = 0; i < 5; i += 1) expect((await request(app, 'owner@example.com')).statusCode).toBe(202);
    const res = await request(app, 'OWNER@EXAMPLE.COM');
    expect(res.statusCode).toBe(429);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ status: 429, detail: 'Too many sign-in emails. Try again later.' });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(890);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(900);
    expect(fake().email.requests).toHaveLength(5);
  });

  it("doesn't count other addresses", async () => {
    const app = appWith();
    for (let i = 0; i < 10; i += 1) expect((await request(app, `someone${String(i)}@example.com`)).statusCode).toBe(202);
    expect((await request(app, 'owner@example.com')).statusCode).toBe(202);
    expect(fake().email.requests).toHaveLength(1);
  });

  it('counts every client together', async () => {
    const app = appWith({ rateLimit: { max: 1, timeWindowMs: 60_000 } });
    expect((await request(app, 'owner@example.com', '203.0.113.7')).statusCode).toBe(202);
    expect((await request(app, 'owner@example.com', '198.51.100.9')).statusCode).toBe(429);
  });

  it('sends again once the window has ended', async () => {
    const app = appWith({ rateLimit: { max: 1, timeWindowMs: 1_000 } });
    expect((await request(app, 'owner@example.com')).statusCode).toBe(202);
    expect((await request(app, 'owner@example.com')).statusCode).toBe(429);
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect((await request(app, 'owner@example.com')).statusCode).toBe(202);
    expect(fake().email.requests).toHaveLength(2);
  });

  it("gives the owner's 202 and another address's 202 the same headers, with no rate-limit ones", async () => {
    const app = appWith();
    const names = (res: Awaited<ReturnType<typeof request>>) =>
      Object.keys(res.headers).filter((name) => !['date', 'x-request-id'].includes(name)).toSorted((a, b) => a.localeCompare(b));
    const owner = await request(app, 'owner@example.com');
    const other = await request(app, 'someone@example.com');
    expect(names(owner)).toEqual(names(other));
    expect(names(owner).some((name) => name.startsWith('x-ratelimit'))).toBe(false);
  });

  // Second code review (2027-01-01): the two limiters keep separate counts.
  it('and the contact form’s limit count apart: using one up leaves the other', async () => {
    const contact = (app: App) => app.inject({ method: 'POST', url: '/contact', payload: validContact, remoteAddress: '203.0.113.7' });
    const app = appWith({ rateLimit: { max: 2, timeWindowMs: 60_000 } });
    for (let i = 0; i < 2; i += 1) expect((await request(app, 'owner@example.com', '203.0.113.7')).statusCode).toBe(202);
    expect((await request(app, 'owner@example.com', '203.0.113.7')).statusCode).toBe(429);
    expect((await contact(app)).statusCode).toBe(202);

    const other = appWith();
    let answered = 202;
    for (let i = 0; i < 20 && answered === 202; i += 1) answered = (await contact(other)).statusCode;
    expect(answered).toBe(429);
    expect((await request(other, 'owner@example.com', '203.0.113.7')).statusCode).toBe(202);
  });

  it('doesn’t count a body the API refuses', async () => {
    const app = appWith({ rateLimit: { max: 1, timeWindowMs: 60_000 } });
    for (let i = 0; i < 3; i += 1) {
      // The owner's address, so a limiter that ran before validation would count it.
      const res = await app.inject({ method: 'POST', url: '/auth/sign-in-links', payload: { email: 'owner@example.com', extra: 1 } });
      expect(res.statusCode).toBe(400);
    }
    expect((await request(app, 'owner@example.com')).statusCode).toBe(202);
  });

  it('puts no limit on using links', async () => {
    const app = appWith();
    for (let i = 0; i < 20; i += 1) {
      const res = await app.inject({ method: 'POST', url: '/auth/sessions', payload: { token: newToken() } });
      expect(res.statusCode).toBe(400);
    }
    const token = newToken();
    await authStore.makeLink(hashToken(token));
    expect((await app.inject({ method: 'POST', url: '/auth/sessions', payload: { token } })).statusCode).toBe(201);
  });
});
