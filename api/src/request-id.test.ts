import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { captureLogs } from './testing/capture-logs.js';
import { resetDatabase, testStore } from './testing/database.js';
import { testAuth } from './testing/auth.js';

beforeEach(resetDatabase);

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function requestId(headers: Record<string, string | string[]> = {}, url = '/health') {
  const app = buildApp({ auth: testAuth(),  store: testStore() });
  const res = await app.inject({ method: 'GET', url, headers });
  return { status: res.statusCode, id: res.headers['x-request-id'] };
}

describe('X-Request-Id', () => {
  it('is generated when the client sends none', async () => {
    expect((await requestId()).id).toMatch(uuid);
  });

  it('differs between requests', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });
    const first = await app.inject({ method: 'GET', url: '/health' });
    const second = await app.inject({ method: 'GET', url: '/health' });

    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id']);
  });

  it.each([
    ['a simple id', 'abc-123'],
    ['a base64-style id', 'aGVsbG8+d29ybGQ/IQ=='],
    ['an id using every allowed punctuation mark', 'web:a.b_c-d+e/f=g@h'],
    ['a 200-character id', 'a'.repeat(200)],
  ])('reuses %s', async (_case, sent) => {
    expect((await requestId({ 'x-request-id': sent })).id).toBe(sent);
  });

  it.each([
    ['a 201-character id', 'a'.repeat(201)],
    ['an id with a space and a quote', 'a b"c'],
    ['an id with a comma', 'a,b'],
    ['an id with a non-ASCII letter', 'café'],
  ])('replaces %s and still answers the request', async (_case, sent) => {
    const { status, id } = await requestId({ 'x-request-id': sent });

    expect(status).toBe(200);
    expect(id).toMatch(uuid);
  });

  it('replaces two X-Request-Id headers sent together', async () => {
    const { id } = await requestId({ 'x-request-id': ['abc', 'def'] });

    expect(id).toMatch(uuid);
  });

  it('is sent on a 404', async () => {
    const { status, id } = await requestId({ 'x-request-id': 'abc-123' }, '/nothing-here');

    expect(status).toBe(404);
    expect(id).toBe('abc-123');
  });

  it('is sent on a malformed URL', async () => {
    const { status, id } = await requestId({ 'x-request-id': 'abc-123' }, '/posts/%E0%A4%A');

    expect(status).toBe(400);
    expect(id).toBe('abc-123');
  });
});

describe('a replaced client id', () => {
  /** Lines about a replaced id are the ones that carry the client's value. */
  const replacedLines = (lines: Record<string, unknown>[]) => lines.filter((line) => 'clientRequestId' in line);

  it('is logged once at info with the new id and the value sent, and nothing at warn or above', async () => {
    const { logger, lines, warnLines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': 'a b"c' } });

    const replaced = replacedLines(lines);
    expect(replaced).toHaveLength(1);
    expect(replaced[0]).toMatchObject({ level: 30, requestId: res.headers['x-request-id'], clientRequestId: 'a b"c' });
    expect(warnLines()).toEqual([]);
  });

  it('is logged cut to its first 200 characters', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    const sent = 'x'.repeat(200) + 'y'.repeat(4800);

    await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': sent } });

    expect(replacedLines(lines)[0]?.clientRequestId).toBe('x'.repeat(200));
  });

  it('is logged on a malformed URL too', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    await app.inject({ method: 'GET', url: '/posts/%E0%A4%A', headers: { 'x-request-id': 'a b' } });

    expect(replacedLines(lines)).toMatchObject([{ clientRequestId: 'a b' }]);
  });

  it('is not logged when the id is valid or absent', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': 'abc-123' } });
    await app.inject({ method: 'GET', url: '/health' });

    expect(replacedLines(lines)).toEqual([]);
  });
});

describe('log lines of a request', () => {
  it('all carry the client id as requestId, including the rejection', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    await app.inject({ method: 'POST', url: '/studio/posts', headers: { 'x-request-id': 'trace-1' }, payload: {} });

    expect(lines.map((line) => line.msg)).toEqual(['incoming request', 'request rejected', 'request completed']);
    expect(lines.map((line) => line.requestId)).toEqual(['trace-1', 'trace-1', 'trace-1']);
  });

  it('link a server failure to the id in the response header', async () => {
    const { logger, errorLines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    app.get('/boom', () => {
      throw new Error('boom');
    });

    const res = await app.inject({ method: 'GET', url: '/boom' });

    expect(errorLines()).toHaveLength(1);
    expect(errorLines()[0]?.requestId).toBe(res.headers['x-request-id']);
  });
});

describe('an empty X-Request-Id', () => {
  it('is replaced like a missing one, without a log line', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': '' } });

    expect(res.headers['x-request-id']).toMatch(uuid);
    expect(lines.filter((line) => 'clientRequestId' in line)).toEqual([]);
  });
});
