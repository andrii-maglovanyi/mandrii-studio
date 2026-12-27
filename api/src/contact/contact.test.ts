import type { LightMyRequestResponse } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/database.js';
import { contactApp, fullContactConfig, storedMessages as storedRows, useFakeServices, validContact as valid } from '../testing/contact-app.js';
import { resetDatabase } from '../testing/database.js';
import { createPostgresContactStore } from './postgres-store.js';
import type { ContactStore } from './store.js';

beforeEach(resetDatabase);
const fake = useFakeServices();

function setup(store?: ContactStore) {
  return contactApp(fake(), store ? { store } : {});
}

// The id is random; compare the rest.
const storedMessages = async () =>
  (await storedRows()).map((row) => ({ name: row.name, email: row.email, message: row.message, emailed_at: row.emailed_at, telegram_sent_at: row.telegram_sent_at }));

/** Asserts a 400 problem+json whose `errors` name exactly `fields`. */
function expectValidationProblem(res: LightMyRequestResponse, fields: string[]) {
  expect(res.statusCode).toBe(400);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  const problem = res.json<{ status: number; errors?: { field: string; message: string }[] }>();
  expect(problem.status).toBe(400);
  const byName = (a: string, b: string) => a.localeCompare(b);
  expect(problem.errors?.map((e) => e.field).toSorted(byName)).toEqual(fields.toSorted(byName));
}

describe('POST /contact', () => {
  it('stores a valid message exactly as sent and answers 202 with no body', async () => {
    const app = setup();
    const message = 'Hello **there**\n\n- one\r\n- two';

    const res = await app.inject({ method: 'POST', url: '/contact', payload: { ...valid, message } });

    expect(res.statusCode).toBe(202);
    expect(res.body).toBe('');
    expect(await storedMessages()).toEqual([
      { name: 'Ann', email: 'Ann@Example.com', message, emailed_at: null, telegram_sent_at: null },
    ]);
  });

  it('names every missing field', async () => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: {} });

    expectValidationProblem(res, ['email', 'message', 'name', 'turnstileToken']);
    expect(await storedMessages()).toEqual([]);
  });

  it('names an unknown field', async () => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, phone: '123' } });

    expectValidationProblem(res, ['phone']);
    expect(await storedMessages()).toEqual([]);
  });

  it.each([
    ['name', 'spaces only', '   '],
    ['name', 'empty', ''],
    ['name', '101 characters', 'n'.repeat(101)],
    ['message', '5001 characters', 'm'.repeat(5001)],
    ['message', 'whitespace only', ' \n\t '],
    ['message', 'empty', ''],
    ['turnstileToken', 'empty', ''],
    ['turnstileToken', '2049 characters', 't'.repeat(2049)],
    ['email', 'without a dot in the domain', 'ann@example'],
    ['email', 'with a header injection', 'ann@example.com\r\nBcc: x@example.com'],
    ['email', 'with a display name', 'Ann <ann@example.com>'],
    ['email', '255 characters', `${'a'.repeat(64)}@${'d'.repeat(60)}.${'d'.repeat(60)}.${'d'.repeat(64)}.com`],
    ['name', 'a number', 42],
  ])('rejects %s %s', async (field, _what, value) => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, [field]: value } });

    expectValidationProblem(res, [field]);
    expect(await storedMessages()).toEqual([]);
  });

  it('names both fields when name is blank and the message too long', async () => {
    const res = await setup().inject({
      method: 'POST',
      url: '/contact',
      payload: { ...valid, name: '   ', message: 'm'.repeat(5001) },
    });

    expectValidationProblem(res, ['message', 'name']);
  });

  it.each(['name', 'message', 'turnstileToken'])('rejects NUL in %s, naming it', async (field) => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, [field]: 'a\u0000b' } });

    expectValidationProblem(res, [field]);
    expect(await storedMessages()).toEqual([]);
  });

  // A long run of letters ending in NUL once made the "visible character, no
  // NUL" pattern backtrack quadratically: about 3.6 s for this input, ~20 min
  // for a 1 MiB body. allErrors runs `pattern` even after `maxLength` fails.
  it.each(['name', 'message'])('rejects a huge %s ending in NUL quickly', { timeout: 30_000 }, async (field) => {
    const app = setup();
    const value = 'a'.repeat(50_000) + '\u0000';

    const started = performance.now();
    const res = await app.inject({ method: 'POST', url: '/contact', payload: { ...valid, [field]: value } });
    const elapsedMs = performance.now() - started;

    expectValidationProblem(res, [field]);
    expect(elapsedMs).toBeLessThan(500);
  });

  // The body limit must fit the largest valid body in its longest encoding:
  // every field at its maximum and every character written as a \u escape,
  // as encoders such as Python's json.dumps do by default. An emoji is a
  // surrogate pair, two escapes, 12 bytes for one character.
  const escaped = (text: string) => [...text].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).map((h) => `\\u${h}`).join('');
  const emoji = (count: number) => '\\ud83d\\ude00'.repeat(count);
  const longestEmail = `${'a'.repeat(64)}@${'d'.repeat(60)}.${'d'.repeat(60)}.${'d'.repeat(63)}.com`;

  it('accepts the largest valid body with every character escaped', async () => {
    const body =
      `{"name":"${emoji(100)}","email":"${escaped(longestEmail)}","message":"${emoji(5000)}",` +
      `"turnstileToken":"${emoji(2048)}","referenceCode":"${emoji(200)}"}`;
    expect(body.length).toBeGreaterThan(89_000);

    const res = await setup().inject({ method: 'POST', url: '/contact', headers: { 'content-type': 'application/json' }, payload: body });

    expect(res.statusCode).toBe(202);
  });

  it('rejects a body over 128 KiB with 413 before reading its fields', async () => {
    const start = `{"name":"Ann","email":"ann@example.com","turnstileToken":"token","message":"`;
    const body = `${start}${'m'.repeat(128 * 1024 + 1 - start.length - 2)}"}`;
    expect(body).toHaveLength(128 * 1024 + 1);

    const res = await setup().inject({ method: 'POST', url: '/contact', headers: { 'content-type': 'application/json' }, payload: body });

    expect(res.statusCode).toBe(413);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ status: 413, detail: 'Request body is too large' });
    expect(await storedMessages()).toEqual([]);
  });

  it.each([
    ['name', '   '],
    ['message', ' '],
    ['email', 'ann@example'],
    ['turnstileToken', 'a\u0000b'],
    ['referenceCode', 'a\u0000b'],
  ])('explains a bad %s in words, not as a regex', async (field, value) => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, [field]: value } });

    const [error] = res.json<{ errors: { field: string; message: string }[] }>().errors;
    expect(error?.field).toBe(field);
    expect(error?.message).not.toMatch(/pattern|\^|\\u/);
  });

  it('accepts the longest valid values', async () => {
    const email = `${'a'.repeat(64)}@${'d'.repeat(60)}.${'d'.repeat(60)}.${'d'.repeat(63)}.com`;
    expect(email).toHaveLength(254);
    const payload = { ...valid, name: 'n'.repeat(100), email, message: 'm'.repeat(5000), turnstileToken: 't'.repeat(2048) };

    const res = await setup().inject({ method: 'POST', url: '/contact', payload });

    expect(res.statusCode).toBe(202);
    expect(await storedMessages()).toHaveLength(1);
  });

  it('counts length in characters, so 100 emoji are a valid name', async () => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, name: '😀'.repeat(100) } });

    expect(res.statusCode).toBe(202);
  });

  describe('when the database fails', () => {
    it('answers 500 problem+json', async () => {
      // Nothing listens on port 1, so every query fails at once.
      const broken = createDatabase('postgres://mandrii:pw@127.0.0.1:1/mandrii_test');
      const res = await setup(createPostgresContactStore(broken)).inject({ method: 'POST', url: '/contact', payload: valid });
      await broken.destroy();

      expect(res.statusCode).toBe(500);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(res.json()).toMatchObject({ status: 500, detail: 'The server failed to handle the request.' });
    });
  });
});

// specs/contact-form "Honeypot field".
describe('POST /contact honeypot', () => {
  it('answers 202, stores nothing and calls no service when referenceCode is filled', async () => {
    // Both notifications on, so a notification reached by mistake would show.
    const app = contactApp(fake(), { config: fullContactConfig });

    const res = await app.inject({ method: 'POST', url: '/contact', payload: { ...valid, referenceCode: 'X-1234' } });
    await app.drainNotifications();

    expect(res.statusCode).toBe(202);
    expect(res.body).toBe('');
    expect(await storedMessages()).toEqual([]);
    expect(fake().siteverify.requests).toEqual([]);
    expect(fake().email.requests).toEqual([]);
    expect(fake().telegram.requests).toEqual([]);
  });

  it('stores as usual when referenceCode is empty', async () => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, referenceCode: '' } });

    expect(res.statusCode).toBe(202);
    expect(await storedMessages()).toHaveLength(1);
  });

  it.each([
    ['a number', 1234],
    ['201 characters', 'r'.repeat(201)],
  ])('rejects referenceCode as %s, naming it', async (_what, referenceCode) => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, referenceCode } });

    expectValidationProblem(res, ['referenceCode']);
    expect(await storedMessages()).toEqual([]);
  });

  it('accepts a referenceCode of 200 characters', async () => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, referenceCode: 'r'.repeat(200) } });

    expect(res.statusCode).toBe(202);
  });
});
