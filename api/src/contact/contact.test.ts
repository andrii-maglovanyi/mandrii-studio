import type { LightMyRequestResponse } from 'fastify';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { createDatabase } from '../db/database.js';
import { resetDatabase, testDatabase, testStore } from '../testing/database.js';
import { createPostgresContactStore } from './postgres-store.js';

beforeEach(resetDatabase);

const devConfig = { turnstileSecretKey: '1x0000000000000000000000000000000AA' };

function setup(contactStore = createPostgresContactStore(testDatabase())) {
  return buildApp({ store: testStore(), contact: { store: contactStore, config: devConfig } });
}

const valid = { name: 'Ann', email: 'Ann@Example.com', message: 'Hello **there**', turnstileToken: 'token' };

const storedMessages = () =>
  testDatabase().selectFrom('contact_messages').select(['name', 'email', 'message', 'emailed_at', 'telegram_sent_at']).execute();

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
  it('answers 202 and stores nothing when referenceCode is filled', async () => {
    const res = await setup().inject({ method: 'POST', url: '/contact', payload: { ...valid, referenceCode: 'X-1234' } });

    expect(res.statusCode).toBe(202);
    expect(res.body).toBe('');
    expect(await storedMessages()).toEqual([]);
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
