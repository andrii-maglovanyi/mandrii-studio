import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { readConfig } from './config.js';
import { registerProblemHandlers } from './problem.js';
import { createServerApp } from './server-app.js';
import { createPostgresAuthStore } from './auth/postgres-store.js';
import { testAuth } from './testing/auth.js';
import { useFakeServices } from './testing/contact-app.js';
import { resetDatabase, separateTestDatabase, testDatabase, testDatabaseUrl, testStore } from './testing/database.js';
import { hostCheck } from './host-check.js';

// specs/api-lifecycle "The API answers only local host names" (design.md §13).

const checked = () => buildApp({ store: testStore(), auth: testAuth(), hostCheck: true });
const get = (app: ReturnType<typeof checked>, host: string, url = '/health') => app.inject({ method: 'GET', url, headers: { host } });

const fake = useFakeServices();

describe('the host check', () => {
  it.each(['127.0.0.1:3000', 'localhost:3000', 'LOCALHOST', '[::1]:3000', 'localhost', 'localhost:1', 'localhost:65535'])('answers Host %j', async (host) => {
    expect((await get(checked(), host)).statusCode).toBe(200);
  });

  it.each([
    'evil.example:3000',
    'localhost.evil.example',
    '127.0.0.1.evil.example',
    'evil-localhost.example',
    'evillocalhost',
    '[::ffff:127.0.0.1]',
    // A port is 1 to 5 digits (second code review): an empty or longer one isn't a port.
    'localhost:',
    '127.0.0.1:',
    'localhost:123456',
    'localhost:3000:3000',
    // Only ports 1 to 65535 (third code review).
    'localhost:0',
    'localhost:65536',
    'localhost:99999',
  ])('answers Host %j with 421 problem+json', async (host) => {
    const res = await get(checked(), host);
    expect(res.statusCode).toBe(421);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ status: 421, detail: 'This address is not served here.' });
  });

  it('answers a request with no Host header with 421', async () => {
    const app = checked();
    await app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const { port } = app.server.address() as AddressInfo;
      const answer = await new Promise<string>((resolve, reject) => {
        const socket = connect(port, '127.0.0.1', () => socket.end('GET /health HTTP/1.0\r\n\r\n'));
        let text = '';
        socket.on('data', (chunk) => (text += String(chunk)));
        socket.on('end', () => resolve(text));
        socket.on('error', reject);
      });
      expect(answer.split('\r\n')[0]).toMatch(/^HTTP\/1\.[01] 421 /);
    } finally {
      await app.close();
    }
  });

  it('runs before any route: a rebound sign-in request sends nothing', async () => {
    await resetDatabase();
    const app = buildApp({
      store: testStore(),
      hostCheck: true,
      auth: {
        store: createPostgresAuthStore(testDatabase()),
        signIn: { ownerEmail: 'owner@example.com', studioUrl: 'https://studio.example', email: { apiKey: 'key', from: 'contact@mandrii.com' } },
        urls: { resend: fake().urls.resend },
      },
    });
    const signIn = (host: string) =>
      app.inject({ method: 'POST', url: '/auth/sign-in-links', headers: { host }, payload: { email: 'owner@example.com' } });
    const res = await signIn('evil.example:3000');
    expect(res.statusCode).toBe(421);
    expect(res.json()).toMatchObject({ status: 421, detail: 'This address is not served here.' });
    expect(fake().email.requests).toHaveLength(0);
    // The same request on a local name does send, so the zero above means something.
    expect((await signIn('127.0.0.1:3000')).statusCode).toBe(202);
    expect(fake().email.requests).toHaveLength(1);
  });

  it('reads the raw Host header, never a forwarded one', async () => {
    const app = Fastify({ trustProxy: true });
    registerProblemHandlers(app);
    app.addHook('onRequest', hostCheck);
    app.get('/x', () => 'ok');
    const res = await app.inject({ method: 'GET', url: '/x', headers: { host: 'evil.example', 'x-forwarded-host': 'localhost' } });
    expect(res.statusCode).toBe(421);
  });

  it('is off unless asked for', async () => {
    const app = buildApp({ store: testStore(), auth: testAuth() });
    expect((await get(app, 'evil.example')).statusCode).toBe(200);
  });

  it.each(['development', 'production'] as const)('is on in the server composition in %s', async (mode) => {
    const result = readConfig({ DATABASE_URL: testDatabaseUrl() });
    if (!result.ok) throw new Error(result.errors.join('\n'));
    const db = separateTestDatabase({});
    const app = createServerApp({ ...result.config, mode }, db, { logger: false });
    try {
      expect((await get(app, 'evil.example')).statusCode).toBe(421);
      expect((await get(app, '127.0.0.1:3000')).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});
