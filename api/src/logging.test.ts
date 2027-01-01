import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loggerOptions } from './logging.js';
import { resetDatabase, testDatabase, testStore } from './testing/database.js';
import { testAuth } from './testing/auth.js';

beforeEach(resetDatabase);

/** The production logger options, writing to memory instead of stdout. */
function productionApp() {
  const raw: string[] = [];
  const stream = { write: (line: string) => raw.push(line) };
  const app = buildApp({ auth: testAuth(),  logger: { ...loggerOptions('production', 'info'), stream }, store: testStore() });
  return { app, raw };
}

describe('credential headers in logs', () => {
  it('are censored when code logs request and response headers', async () => {
    const { app, raw } = productionApp();
    app.get('/debug', (request, reply) => {
      void reply.header('set-cookie', 'session=s3cret');
      // Not under `req`/`res`: Fastify's serializers for those already drop headers.
      request.log.info({ headers: request.headers }, 'request headers');
      request.log.info({ upstream: { headers: request.headers } }, 'nested request headers');
      request.log.info({ response: { headers: reply.getHeaders() } }, 'response headers');
      return 'ok';
    });

    await app.inject({
      method: 'GET',
      url: '/debug',
      headers: { authorization: 'Bearer s3cret', cookie: 'session=s3cret' },
    });

    expect(raw.filter((line) => line.includes('headers'))).toHaveLength(3);
    for (const line of raw) expect(line).not.toContain('s3cret');
  });

  it('keeps the header names, so a reader can see one was sent', async () => {
    const { app, raw } = productionApp();
    app.get('/debug', (request) => {
      request.log.info({ headers: request.headers }, 'request headers');
      return 'ok';
    });

    await app.inject({ method: 'GET', url: '/debug', headers: { authorization: 'Bearer s3cret' } });

    const line = raw.find((entry) => entry.includes('request headers')) ?? '';
    expect(JSON.parse(line)).toMatchObject({ headers: { authorization: '[Redacted]' } });
  });
});

describe('production log lines', () => {
  it('are each one JSON object with level, time and msg', async () => {
    const { app, raw } = productionApp();

    await app.inject({ method: 'GET', url: '/health' });

    expect(raw.length).toBeGreaterThan(0);
    for (const line of raw) {
      expect(line.endsWith('\n')).toBe(true);
      expect(JSON.parse(line)).toMatchObject({ level: 30, time: expect.any(Number) as unknown, msg: expect.any(String) as unknown });
    }
  });
});

describe('LOG_LEVEL', () => {
  function appAt(level: 'info' | 'warn') {
    const raw: string[] = [];
    const stream = { write: (line: string) => raw.push(line) };
    const app = buildApp({ auth: testAuth(),  logger: { ...loggerOptions('production', level), stream }, store: testStore() });
    return { app, raw };
  }

  it('warn writes no line for a successful request', async () => {
    const { app, raw } = appAt('warn');

    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(raw).toEqual([]);
  });

  it('info writes the request lines but not debug lines', async () => {
    const { app, raw } = appAt('info');
    app.get('/debug', (request) => {
      request.log.debug('detail for a bug hunt');
      return 'ok';
    });

    await app.inject({ method: 'GET', url: '/debug' });

    const messages = raw.map((line) => (JSON.parse(line) as { msg: string }).msg);
    expect(messages).toEqual(['incoming request', 'request completed']);
  });
});

describe('query strings in logs', () => {
  it('are left out, and the incoming-request line keeps the path', async () => {
    const { app, raw } = productionApp();

    await app.inject({ method: 'GET', url: '/posts?token=SECRET123' });

    for (const line of raw) expect(line).not.toContain('SECRET123');
    const incoming = raw.map((line) => JSON.parse(line) as { msg: string; req?: { url: string; method: string } }).find((line) => line.msg === 'incoming request');
    expect(incoming?.req).toMatchObject({ method: 'GET', url: '/posts' });
  });
});

describe('the req serializer', () => {
  it('accepts any value logged as req, so logging never fails a request', async () => {
    const { app, raw } = productionApp();
    app.get('/foreign', (request) => {
      request.log.info({ req: {} }, 'empty req');
      request.log.info({ req: { url: 42, method: 'GET' } }, 'odd req');
      return 'ok';
    });

    const res = await app.inject({ method: 'GET', url: '/foreign' });

    expect(res.statusCode).toBe(200);
    const odd = raw.map((line) => JSON.parse(line) as { msg: string; req?: unknown }).find((line) => line.msg === 'odd req');
    expect(odd?.req).toEqual({ method: 'GET' });
  });
});

describe('the req serializer and hostile objects', () => {
  it('logs {} when reading the object throws, and the request still answers 200', async () => {
    const { app, raw } = productionApp();
    app.get('/hostile', (request) => {
      const hostile = {
        get url(): string {
          throw new Error('getter exploded');
        },
      };
      request.log.info({ req: hostile }, 'hostile req');
      return 'ok';
    });

    const res = await app.inject({ method: 'GET', url: '/hostile' });

    expect(res.statusCode).toBe(200);
    const line = raw.map((entry) => JSON.parse(entry) as { msg: string; req?: unknown }).find((entry) => entry.msg === 'hostile req');
    expect(line?.req).toEqual({});
  });
});

describe('database errors in the logs', () => {
  function capture() {
    const lines: string[] = [];
    const stream = { write: (line: string) => lines.push(line) };
    return { logger: { ...loggerOptions('production', 'info'), stream }, lines };
  }

  it('keep the code and constraint, but not the row values Postgres puts in the detail', async () => {
    const { logger, lines } = capture();
    // A store whose query the database rejects, with a row holding an email.
    const failing = {
      ...testStore(),
      listStudioPosts: async () => {
        await testDatabase()
          .insertInto('contact_messages')
          .values({ name: 'Ann', email: 'ann@example.com', message: '   ' })
          .execute();
        return { items: [], next: null };
      },
    };
    const app = buildApp({ auth: testAuth(),  logger, store: failing });

    const res = await app.inject({ method: 'GET', url: '/studio/posts' });

    expect(res.statusCode).toBe(500);
    const errorLine = lines.map((line) => JSON.parse(line) as { level: number; err?: Record<string, unknown> }).find((line) => line.level === 50);
    expect(errorLine?.err).toMatchObject({ code: '23514', constraint: 'contact_messages_message_format' });
    expect(lines.join('\n')).not.toContain('ann@example.com');
  });

  it('a 409 slug clash writes no database detail', async () => {
    const { logger, lines } = capture();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    const post = { title: 'Hello', slug: 'hello', body: '' };
    await app.inject({ method: 'POST', url: '/studio/posts', payload: post });

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: post });

    expect(res.statusCode).toBe(409);
    expect(lines.join('\n')).not.toContain('Key (slug)=');
  });
});
