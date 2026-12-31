import { beforeEach, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { buildApp } from './app.js';
import { frameworkErrorHandler, sendRejectedProblem } from './problem.js';
import { captureLogs } from './testing/capture-logs.js';
import { resetDatabase, testStore } from './testing/database.js';
import { testAuth } from './testing/auth.js';

beforeEach(resetDatabase);

describe('server error logging', () => {
  it('logs an unexpected failure once at error level with its path, not in the body', async () => {
    const { logger, errorLines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    app.get('/boom', () => {
      throw new Error('db password wrong');
    });

    const res = await app.inject({ method: 'GET', url: '/boom?x=1' });

    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('db password wrong');
    expect(errorLines()).toHaveLength(1);
    const [line] = errorLines();
    expect(JSON.stringify(line)).toContain('db password wrong');
    expect(line?.path).toBe('/boom');
  });

  it.each([
    ['an unexpected failure', 'GET', '/boom', undefined],
    ['an invalid body', 'POST', '/studio/posts', {}],
  ] as const)('logs the same status it sends for %s', async (_case, method, url, payload) => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    app.get('/boom', () => {
      throw new Error('db password wrong');
    });

    const res = await app.inject({ method, url, ...(payload ? { payload } : {}) });

    const logged = lines.filter((line) => 'status' in line).map((line) => line.status);
    expect(logged).toEqual([res.statusCode]);
  });

  it('writes no error-level log for an invalid body', async () => {
    const { logger, errorLines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: {} });

    expect(res.statusCode).toBe(400);
    expect(errorLines()).toEqual([]);
  });
});

describe('problem+json errors', () => {
  it('unknown route returns 404 problem+json', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/nothing-here' });

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: expect.any(String) as unknown,
      instance: '/nothing-here',
      requestId: res.headers['x-request-id'],
    });
  });

  it('leaves the query string out of instance', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/nothing-here?token=abc' });

    expect(res.json()).toMatchObject({ status: 404, instance: '/nothing-here' });
  });

  it('leaves the query string out of the not-found detail', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/nothing-here?token=abc' });

    expect(res.json()).toMatchObject({ detail: 'No route for GET /nothing-here.' });
  });

  it('POST /health returns 404 problem+json', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'POST', url: '/health' });

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', status: 404 });
  });

  it('malformed URL escape returns 400 problem+json', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/posts/%E0%A4%A' });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Bad Request', status: 400 });
    expect(res.json<{ instance: unknown }>().instance).toBe('/posts/%E0%A4%A');
  });

  it('unexpected error returns 500 without the error message', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    app.get('/boom', () => {
      throw new Error('secret database password in message');
    });

    const res = await app.inject({ method: 'GET', url: '/boom' });

    expect(res.statusCode).toBe(500);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toEqual({
      type: 'about:blank',
      title: 'Internal Server Error',
      status: 500,
      detail: expect.any(String) as unknown,
      instance: '/boom',
      requestId: res.headers['x-request-id'],
    });
    expect(res.body).not.toContain('secret');
    expect(res.body).not.toContain('at ');
  });
});

describe('requestId in problem bodies', () => {
  it('holds the client id on a 400', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'POST', url: '/studio/posts', headers: { 'x-request-id': 'trace-1' }, payload: {} });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ requestId: 'trace-1' });
  });

  it.each([
    ['a 404', '/nothing-here', 404],
    ['a malformed URL', '/posts/%E0%A4%A', 400],
  ])('equals the response header on %s', async (_case, url, status) => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'GET', url });

    expect(res.statusCode).toBe(status);
    const header = res.headers['x-request-id'];
    expect(header).toEqual(expect.any(String));
    expect(res.json()).toMatchObject({ requestId: header });
  });

  it('on a 500 equals the header and the error log line', async () => {
    const { logger, errorLines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    app.get('/boom', () => {
      throw new Error('boom');
    });

    const res = await app.inject({ method: 'GET', url: '/boom' });

    const header = res.headers['x-request-id'];
    expect(header).toEqual(expect.any(String));
    expect(res.json()).toMatchObject({ requestId: header });
    expect(errorLines()[0]?.requestId).toBe(header);
  });
});

describe('client error log lines', () => {
  // specs/api-logging "Invalid body": only `body` is required, so {} has one invalid field.
  it('count one invalid field for an empty object', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    await app.inject({ method: 'POST', url: '/studio/posts', payload: {} });

    const rejected = lines.filter((line) => line.msg === 'request rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ level: 30, status: 400, path: '/studio/posts', invalidFields: 1 });
    expect(JSON.stringify(lines)).not.toContain('    at ');
  });

  it('are one short info line with status, path, code and the number of invalid fields', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    // A missing body and a bad slug: two invalid fields.
    await app.inject({ method: 'POST', url: '/studio/posts?x=1', payload: { slug: 'Bad Slug' } });

    const rejected = lines.filter((line) => line.msg === 'request rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ level: 30, status: 400, path: '/studio/posts', code: 'FST_ERR_VALIDATION', invalidFields: 2 });
    expect(rejected[0]).not.toHaveProperty('err');
    expect(JSON.stringify(lines)).not.toContain('    at ');
  });

  it('stay small when the body has thousands of unknown fields', async () => {
    const raw: string[] = [];
    const app = buildApp({ auth: testAuth(),  logger: { level: 'info', stream: { write: (line: string) => raw.push(line) } }, store: testStore() });
    const payload: Record<string, string> = { title: 'Hello', slug: 'hello', body: '' };
    for (let i = 0; i < 10_000; i++) payload[`extra${i}`] = 'x';

    await app.inject({ method: 'POST', url: '/studio/posts', payload });

    expect(raw.length).toBeGreaterThan(0);
    expect(Math.max(...raw.map((line) => line.length))).toBeLessThan(2_000);
  });
});

describe('4xx details', () => {
  it('hide the message of an application error that carries a 4xx status', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    app.get('/custom', () => {
      throw Object.assign(new Error('secret=db-password'), { statusCode: 400 });
    });

    const res = await app.inject({ method: 'GET', url: '/custom' });

    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain('secret=db-password');
    expect(res.json()).toMatchObject({ detail: 'The request could not be processed.' });
  });

  it.each([
    ['malformed JSON', '{bad', 'application/json', 400, "Body is not valid JSON but content-type is set to 'application/json'"],
    ['an unsupported media type', '<a/>', 'text/xml', 415, 'Unsupported Media Type'],
  ])("keep Fastify's own message for %s", async (_case, payload, type, status, detail) => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'POST', url: '/studio/posts', payload, headers: { 'content-type': type } });

    expect(res.statusCode).toBe(status);
    expect(res.json()).toMatchObject({ detail });
  });
});

describe('rejections outside onError', () => {
  const rejected = (lines: Record<string, unknown>[]) => lines.filter((line) => line.msg === 'request rejected');

  it('an unknown route logs one rejection line with status 404 and the path', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    await app.inject({ method: 'GET', url: '/nothing-here?token=abc' });

    expect(rejected(lines)).toMatchObject([{ level: 30, status: 404, path: '/nothing-here' }]);
    expect(JSON.stringify(lines)).not.toContain('token=abc');
  });

  it('a malformed URL logs one rejection line and shows neither the URL nor its query', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/posts/%E0%A4%A?token=abc' });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ detail: 'The request URL is malformed.' });
    expect(res.body).not.toContain('token=abc');
    expect(rejected(lines)).toMatchObject([{ level: 30, status: 400, path: '/posts/%E0%A4%A' }]);
    expect(JSON.stringify(lines)).not.toContain('token=abc');
  });
});

describe('fixed details for Fastify client errors', () => {
  const jsonDetail = "Body is not valid JSON but content-type is set to 'application/json'";

  it('ignore the message of an error that borrows a Fastify code', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    app.get('/forged', () => {
      throw Object.assign(new Error('forged-secret'), { statusCode: 400, code: 'FST_ERR_CTP_INVALID_JSON_BODY' });
    });

    const res = await app.inject({ method: 'GET', url: '/forged' });

    expect(res.body).not.toContain('forged-secret');
    expect(res.json()).toMatchObject({ status: 400, detail: jsonDetail });
  });

  it.each([
    ['FST_ERR_CTP_INVALID_JSON_BODY', 400, jsonDetail],
    ['FST_ERR_CTP_EMPTY_JSON_BODY', 400, "Body cannot be empty when content-type is set to 'application/json'"],
    ['FST_ERR_CTP_BODY_TOO_LARGE', 413, 'Request body is too large'],
    ['FST_ERR_CTP_INVALID_MEDIA_TYPE', 415, 'Unsupported Media Type'],
    ['FST_ERR_CTP_INVALID_CONTENT_LENGTH', 400, 'Request body size did not match Content-Length'],
  ])('%s gets its fixed detail', async (code, statusCode, detail) => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    app.get('/thrown', () => {
      throw Object.assign(new Error('anything'), { statusCode, code });
    });

    const res = await app.inject({ method: 'GET', url: '/thrown' });

    expect(res.json()).toMatchObject({ status: statusCode, detail });
  });
});

describe('framework errors', () => {
  it('an overlong URL parameter gets 414 with its own detail', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'GET', url: `/studio/posts/${'a'.repeat(101)}` });

    expect(res.statusCode).toBe(414);
    expect(res.json()).toMatchObject({ status: 414, detail: 'The request URL is too long.' });
  });

  it('a 5xx keeps its status, gets the generic detail and an error-level line', async () => {
    const { logger, errorLines } = captureLogs();
    // An async route constraint that fails is how Fastify sends a 500 to frameworkErrors.
    const failingTenant = {
      name: 'tenant',
      storage: () => {
        const handlers = new Map<unknown, unknown>();
        return { get: (key: unknown) => handlers.get(key) ?? null, set: (key: unknown, handler: unknown) => handlers.set(key, handler) };
      },
      // The async form (a third `done` argument) isn't in find-my-way's types.
      deriveConstraint: (_req: unknown, _ctx: unknown, done: (error: Error | null, value?: string) => void) => {
        done(new Error('constraint store is down'));
      },
      validate: () => true,
    };
    const app = Fastify({
      logger,
      frameworkErrors: frameworkErrorHandler,
      routerOptions: { constraints: { tenant: failingTenant as never } },
    });
    app.get('/tenant', { constraints: { tenant: 'a' } }, () => 'ok');

    const res = await app.inject({ method: 'GET', url: '/tenant' });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toMatchObject({ status: 500, detail: 'The server failed to handle the request.' });
    expect(errorLines()).toHaveLength(1);
  });
});

describe('error codes named like Object properties', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('%s gets the generic detail', async (code) => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    app.get('/odd', () => {
      throw Object.assign(new Error('odd'), { statusCode: 400, code });
    });

    const res = await app.inject({ method: 'GET', url: '/odd' });

    expect(res.json()).toMatchObject({ status: 400, detail: 'The request could not be processed.' });
  });
});

describe('a route rejection with a list of field errors', () => {
  it('answers 400 problem+json with the errors, and logs one short line with their number', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    app.get('/reject', (_request, reply) =>
      sendRejectedProblem(reply, 400, 'Two names are invalid.', [
        { field: 'tags.0', message: 'is not valid' },
        { field: 'tags.2', message: 'is not valid either' },
      ]),
    );

    const res = await app.inject({ method: 'GET', url: '/reject?x=1' });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({
      title: 'Bad Request',
      detail: 'Two names are invalid.',
      instance: '/reject',
      errors: [
        { field: 'tags.0', message: 'is not valid' },
        { field: 'tags.2', message: 'is not valid either' },
      ],
    });
    const rejected = lines.filter((line) => line.msg === 'request rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ status: 400, path: '/reject', invalidFields: 2 });
  });

  it('without a list the problem has no errors member and the log line has no count', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    app.get('/reject', (_request, reply) => sendRejectedProblem(reply, 409, 'Taken.'));

    const res = await app.inject({ method: 'GET', url: '/reject' });

    expect(res.json()).not.toHaveProperty('errors');
    expect(lines.find((line) => line.msg === 'request rejected')).not.toHaveProperty('invalidFields');
  });
});
