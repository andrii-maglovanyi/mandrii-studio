import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ContactConfig } from '../config.js';
import { captureLogs } from '../testing/capture-logs.js';
import { contactApp, useFakeServices } from '../testing/contact-app.js';
import { resetDatabase, testDatabase } from '../testing/database.js';
import type { FakeAnswer } from '../testing/fake-services.js';

beforeEach(resetDatabase);
const fake = useFakeServices();

// Recognisable values: none may appear in any log line (design.md §7).
const secrets = {
  name: 'Secret Name',
  email: 'secret@example.com',
  message: 'Secret message text',
  token: 'secret-turnstile-token',
  turnstileSecret: '0x4AAAAAAAsecret-turnstile-key',
  apiKey: 'resend-secret-api-key-value',
  botToken: '424242:secret-telegram-bot-token',
};

const config: ContactConfig = {
  turnstileSecretKey: secrets.turnstileSecret,
  email: { apiKey: secrets.apiKey, from: 'contact@mandrii.com', to: 'owner@example.com' },
  telegram: { botToken: secrets.botToken, chatId: '987654' },
};

const payload = { name: secrets.name, email: secrets.email, message: secrets.message, turnstileToken: secrets.token };

async function logsOf(options: { body?: object; siteverify?: FakeAnswer; email?: FakeAnswer; telegramUrl?: string; status: number }) {
  const { logger, lines } = captureLogs('trace');
  if (options.siteverify) fake().siteverify.respond(options.siteverify);
  if (options.email) fake().email.respond(options.email);
  const urls = { ...fake().urls, ...(options.telegramUrl ? { telegram: options.telegramUrl } : {}) };
  const app = contactApp(fake(), { config, urls }, logger);

  const res = await app.inject({ method: 'POST', url: '/contact', payload: options.body ?? payload });
  expect(res.statusCode).toBe(options.status);
  await app.drainNotifications();
  await app.close();
  return lines.map((line) => JSON.stringify(line));
}

function expectNoSecrets(lines: string[]) {
  expect(lines.length).toBeGreaterThan(0);
  for (const value of Object.values(secrets)) {
    expect(lines.filter((line) => line.includes(value))).toEqual([]);
  }
  // The services' URLs: the Telegram bot token is part of one.
  expect(lines.filter((line) => line.includes(fake().urls.telegram))).toEqual([]);
}

// specs/api-logging "Contact details never reach the logs" and
// "Outbound calls never log secrets or raw errors".
describe('contact logs', () => {
  it('hold no contact details for a 400', async () => {
    expectNoSecrets(await logsOf({ body: { ...payload, message: 'm'.repeat(5001) + secrets.message }, status: 400 }));
  });

  it('hold no contact details for a rejected token', async () => {
    const siteverify = { status: 200, json: { success: false, 'error-codes': ['invalid-input-response'] } };
    expectNoSecrets(await logsOf({ siteverify, status: 400 }));
  });

  it('hold no contact details or secret for a Turnstile outage', async () => {
    expectNoSecrets(await logsOf({ siteverify: { status: 502, text: `bad gateway ${secrets.turnstileSecret}` }, status: 503 }));
  });

  it('hold no contact details or secret for a wrong-secret answer', async () => {
    const siteverify = { status: 200, json: { success: false, 'error-codes': ['invalid-input-secret'], echo: secrets.turnstileSecret } };
    expectNoSecrets(await logsOf({ siteverify, status: 503 }));
  });

  it('hold no address for a failed email whose answer repeats it', async () => {
    const email = { status: 500, json: { message: `could not send to ${secrets.email}`, key: secrets.apiKey } };
    const lines = await logsOf({ email, status: 202 });

    expectNoSecrets(lines);
    expect(lines.filter((line) => line.includes('"service":"email"') && line.includes('"outcome":"http-500"'))).toHaveLength(1);
  });

  it('hold no API key for a Resend 401', async () => {
    const lines = await logsOf({ email: { status: 401, json: { message: `invalid key ${secrets.apiKey}` } }, status: 202 });

    expectNoSecrets(lines);
    expect(lines.filter((line) => line.includes('"outcome":"http-401"'))).toHaveLength(1);
  });

  it('hold no bot token or URL for a Telegram network failure', async () => {
    const lines = await logsOf({ telegramUrl: 'http://127.0.0.1:1', status: 202 });

    expectNoSecrets(lines);
    expect(lines.filter((line) => line.includes('127.0.0.1:1'))).toEqual([]);
    expect(lines.filter((line) => line.includes('"service":"telegram"') && line.includes('"outcome":"network"'))).toHaveLength(1);
  });

  it('hold no contact details for a failed insert', async () => {
    // A real Postgres error whose detail would quote the row ("Failing row contains ...").
    await sql`ALTER TABLE contact_messages ADD CONSTRAINT logs_test_reject CHECK (name <> 'Secret Name')`.execute(testDatabase());
    try {
      const lines = await logsOf({ status: 500 });

      expectNoSecrets(lines);
      expect(lines.filter((line) => line.includes('logs_test_reject'))).not.toEqual([]);
    } finally {
      await sql`ALTER TABLE contact_messages DROP CONSTRAINT logs_test_reject`.execute(testDatabase());
    }
  });
});
