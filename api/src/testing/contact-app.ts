import { afterEach, beforeEach } from 'vitest';
import type { FastifyServerOptions } from 'fastify';
import { buildApp } from '../app.js';
import type { ContactConfig } from '../config.js';
import { createPostgresContactStore } from '../contact/postgres-store.js';
import type { ContactOptions } from '../contact/routes.js';
import { testDatabase, testStore } from './database.js';
import { type FakeServices, startFakeServices } from './fake-services.js';
import { testAuth } from './auth.js';

/** Cloudflare's published always-pass secret, the development default. */
export const alwaysPassSecret = '1x0000000000000000000000000000000AA';

/** Development defaults: the test secret, both notifications off. */
export const devContactConfig: ContactConfig = { turnstileSecretKey: alwaysPassSecret };

/** Both notifications on, with recognisable fake values. */
export const fullContactConfig: ContactConfig = {
  turnstileSecretKey: alwaysPassSecret,
  email: { apiKey: 'resend-api-key-value', from: 'Mandrii Studio <contact@mandrii.com>', to: 'owner@example.com' },
  telegram: { botToken: '123456:telegram-bot-token-value', chatId: '987654' },
};

export const validContact = { name: 'Ann', email: 'Ann@Example.com', message: 'Hello **there**', turnstileToken: 'token' };

/**
 * A fresh fake services server for every test in the file, closed after it.
 * Returns a getter, because the server only exists once a test starts.
 */
export function useFakeServices(): () => FakeServices {
  let fake: FakeServices | undefined;
  beforeEach(async () => {
    fake = await startFakeServices();
  });
  afterEach(async () => {
    await fake?.close();
    fake = undefined;
  });
  return () => {
    if (!fake) throw new Error('useFakeServices: no test is running');
    return fake;
  };
}

/** A timeout for tests that make a service hang on purpose. */
export const hangTimeoutMs = 100;

/**
 * Contact options pointing at the fake services, never the real ones. The
 * 2 s timeouts leave room for a slow CI machine; a test that makes a service
 * hang sets `hangTimeoutMs` instead.
 */
export function contactOptions(fake: FakeServices, overrides: Partial<ContactOptions> = {}): ContactOptions {
  return {
    store: createPostgresContactStore(testDatabase()),
    config: devContactConfig,
    urls: fake.urls,
    turnstileTimeoutMs: 2_000,
    notificationTimeoutMs: 2_000,
    ...overrides,
  };
}

export function contactApp(
  fake: FakeServices,
  overrides: Partial<ContactOptions> = {},
  logger?: FastifyServerOptions['logger'],
) {
  return buildApp({ auth: testAuth(),  logger, store: testStore(), contact: contactOptions(fake, overrides) });
}

export const storedMessages = () =>
  testDatabase()
    .selectFrom('contact_messages')
    .select(['id', 'name', 'email', 'message', 'emailed_at', 'telegram_sent_at'])
    .orderBy('created_at')
    .execute();
