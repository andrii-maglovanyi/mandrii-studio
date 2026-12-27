import { describe, expect, it } from 'vitest';
import { readConfig } from './config.js';

// Every valid configuration needs a database URL (api-lifecycle spec).
const withDb = { DATABASE_URL: 'postgres://mandrii:pw@127.0.0.1:5432/mandrii' };
const databaseUrl = withDb.DATABASE_URL;

// Cloudflare's published always-pass test secret: the default outside production.
const alwaysPass = '1x0000000000000000000000000000000AA';
const devContact = { turnstileSecretKey: alwaysPass };

// Every valid production configuration also needs the six contact variables.
const prodContact = {
  TURNSTILE_SECRET_KEY: '0x4AAAAAAAreal-secret-value',
  RESEND_API_KEY: 'resend-key-value',
  CONTACT_EMAIL_FROM: 'Mandrii Studio <contact@mandrii.com>',
  CONTACT_EMAIL_TO: 'owner@example.com',
  TELEGRAM_BOT_TOKEN: '123456:telegram-token-value',
  TELEGRAM_CHAT_ID: '987654',
};

describe('readConfig', () => {
  it('defaults to development on 127.0.0.1:3000 at level info', () => {
    expect(readConfig(withDb)).toEqual({
      ok: true,
      config: { mode: 'development', port: 3000, host: '127.0.0.1', logLevel: 'info', databaseUrl, contact: devContact },
    });
  });

  it('gives test mode the development defaults', () => {
    expect(readConfig({ ...withDb, NODE_ENV: 'test' })).toEqual({
      ok: true,
      config: { mode: 'test', port: 3000, host: '127.0.0.1', logLevel: 'info', databaseUrl, contact: devContact },
    });
  });

  it('reads every variable', () => {
    expect(
      readConfig({ ...withDb, ...prodContact, NODE_ENV: 'production', PORT: '8080', HOST: '0.0.0.0', LOG_LEVEL: 'debug' }),
    ).toEqual({
      ok: true,
      config: {
        mode: 'production',
        port: 8080,
        host: '0.0.0.0',
        logLevel: 'debug',
        databaseUrl,
        contact: {
          turnstileSecretKey: prodContact.TURNSTILE_SECRET_KEY,
          email: { apiKey: 'resend-key-value', from: prodContact.CONTACT_EMAIL_FROM, to: 'owner@example.com' },
          telegram: { botToken: prodContact.TELEGRAM_BOT_TOKEN, chatId: '987654' },
        },
      },
    });
  });

  it('treats empty values as unset', () => {
    expect(readConfig({ ...withDb, NODE_ENV: '', PORT: '', HOST: '', LOG_LEVEL: '' })).toEqual({
      ok: true,
      config: { mode: 'development', port: 3000, host: '127.0.0.1', logLevel: 'info', databaseUrl, contact: devContact },
    });
  });

  it('reads LOG_LEVEL in any letter case', () => {
    const result = readConfig({ ...withDb, LOG_LEVEL: 'WARN' });
    expect(result.ok && result.config.logLevel).toBe('warn');
  });

  it.each(['0', '65535'])('accepts PORT %j', (PORT) => {
    const result = readConfig({ ...withDb, PORT });
    expect(result.ok && result.config.port).toBe(Number(PORT));
  });

  it.each([' 127.0.0.1', '127.0.0.1 '])('rejects a HOST with spaces around it: %j', (HOST) => {
    expect(readConfig({ ...withDb, HOST })).toEqual({ ok: false, errors: [`HOST must not have spaces around it, got "${HOST}".`] });
  });

  it('rejects a HOST of only spaces', () => {
    expect(readConfig({ ...withDb, HOST: '  ' })).toEqual({ ok: false, errors: ['HOST must not be blank.'] });
  });

  it.each(['abc', '70000', '-1', '3.5', ' ', '1e3', '0x50', '3000.0', '+80', ' 80', '65536'])('rejects PORT %j', (PORT) => {
    expect(readConfig({ ...withDb, PORT })).toEqual({
      ok: false,
      errors: [`PORT must be an integer from 0 to 65535, got "${PORT}".`],
    });
  });

  it('rejects an unknown NODE_ENV, naming the allowed values', () => {
    expect(readConfig({ ...withDb, NODE_ENV: 'staging' })).toEqual({
      ok: false,
      errors: ['NODE_ENV must be one of development, production, test, got "staging".'],
    });
  });

  it('rejects an unknown LOG_LEVEL, naming the allowed values', () => {
    expect(readConfig({ ...withDb, LOG_LEVEL: 'verbose' })).toEqual({
      ok: false,
      errors: ['LOG_LEVEL must be one of fatal, error, warn, info, debug, trace, silent, got "verbose".'],
    });
  });

  it('reports every bad variable at once', () => {
    expect(readConfig({ ...withDb, PORT: 'abc', NODE_ENV: 'prod' })).toEqual({
      ok: false,
      errors: [
        'NODE_ENV must be one of development, production, test, got "prod".',
        'PORT must be an integer from 0 to 65535, got "abc".',
      ],
    });
  });

  it('requires PORT and HOST in production', () => {
    expect(readConfig({ ...withDb, ...prodContact, NODE_ENV: 'production' })).toEqual({
      ok: false,
      errors: ['PORT is required in production.', 'HOST is required in production.'],
    });
  });

  it.each(['development', 'test', 'production'])('requires DATABASE_URL in %s', (NODE_ENV) => {
    const result = readConfig({ ...prodContact, NODE_ENV, PORT: '3000', HOST: '127.0.0.1' });
    expect(result).toEqual({ ok: false, errors: ['DATABASE_URL is required.'] });
  });

  it.each(['mysql://mandrii:s3cret@127.0.0.1/mandrii', 'not a url s3cret', 'postgres-ish:s3cret'])(
    'rejects DATABASE_URL %j without quoting it',
    (DATABASE_URL) => {
      const result = readConfig({ DATABASE_URL });
      expect(result).toEqual({ ok: false, errors: ['DATABASE_URL must be a postgres:// or postgresql:// URL.'] });
    },
  );

  it.each(['postgres://mandrii:pw@127.0.0.1:5432/mandrii', 'postgresql://mandrii:pw@db.example.com/mandrii'])(
    'accepts DATABASE_URL %j',
    (DATABASE_URL) => {
      const result = readConfig({ DATABASE_URL });
      expect(result.ok && result.config.databaseUrl).toBe(DATABASE_URL);
    },
  );

  it('treats an empty PORT as missing in production', () => {
    expect(readConfig({ ...withDb, ...prodContact, NODE_ENV: 'production', PORT: '', HOST: '127.0.0.1' })).toEqual({
      ok: false,
      errors: ['PORT is required in production.'],
    });
  });
});

// specs/api-lifecycle "Contact services are configured and never shown" and
// "Test secrets never protect production"; design.md §6.
describe('readConfig: contact variables', () => {
  const production = { ...withDb, ...prodContact, NODE_ENV: 'production', PORT: '8080', HOST: '0.0.0.0' };
  const errorsOf = (env: Record<string, string | undefined>) => {
    const result = readConfig(env);
    return result.ok ? [] : result.errors;
  };

  it.each(Object.keys(prodContact))('production without %s names it', (name) => {
    expect(errorsOf({ ...production, [name]: undefined })).toEqual([`${name} is required in production.`]);
  });

  it('production with an empty value treats it as missing', () => {
    expect(errorsOf({ ...production, RESEND_API_KEY: '' })).toEqual(['RESEND_API_KEY is required in production.']);
  });

  it.each([alwaysPass, '2x0000000000000000000000000000000AA', '3x0000000000000000000000000000000AA'])(
    'production with the test secret %s names TURNSTILE_SECRET_KEY',
    (secret) => {
      expect(errorsOf({ ...production, TURNSTILE_SECRET_KEY: secret })).toEqual([
        "TURNSTILE_SECRET_KEY must not be one of Cloudflare's test secrets in production.",
      ]);
    },
  );

  it('development with none starts with the always-pass secret and both notifications off', () => {
    const result = readConfig(withDb);
    expect(result.ok && result.config.contact).toEqual({ turnstileSecretKey: alwaysPass });
  });

  it('development accepts a real secret and both groups', () => {
    const result = readConfig({ ...withDb, ...prodContact });
    expect(result.ok && result.config.contact).toEqual({
      turnstileSecretKey: prodContact.TURNSTILE_SECRET_KEY,
      email: { apiKey: 'resend-key-value', from: prodContact.CONTACT_EMAIL_FROM, to: 'owner@example.com' },
      telegram: { botToken: prodContact.TELEGRAM_BOT_TOKEN, chatId: '987654' },
    });
  });

  it('development accepts the email group alone', () => {
    const { RESEND_API_KEY, CONTACT_EMAIL_FROM, CONTACT_EMAIL_TO } = prodContact;
    const result = readConfig({ ...withDb, RESEND_API_KEY, CONTACT_EMAIL_FROM, CONTACT_EMAIL_TO });
    expect(result.ok && result.config.contact).toEqual({
      turnstileSecretKey: alwaysPass,
      email: { apiKey: RESEND_API_KEY, from: CONTACT_EMAIL_FROM, to: CONTACT_EMAIL_TO },
    });
  });

  it('a partial email group names the missing variables', () => {
    expect(errorsOf({ ...withDb, RESEND_API_KEY: prodContact.RESEND_API_KEY })).toEqual([
      'CONTACT_EMAIL_FROM is required when the other email variables are set.',
      'CONTACT_EMAIL_TO is required when the other email variables are set.',
    ]);
  });

  it('a partial Telegram group names the missing variable', () => {
    expect(errorsOf({ ...withDb, TELEGRAM_CHAT_ID: '987654' })).toEqual([
      'TELEGRAM_BOT_TOKEN is required when the other Telegram variables are set.',
    ]);
  });

  it.each([
    ['TURNSTILE_SECRET_KEY', 'real secret'],
    ['RESEND_API_KEY', 'key\twith-tab'],
    ['TELEGRAM_BOT_TOKEN', '123456:token\n'],
    ['TELEGRAM_BOT_TOKEN', '123456: token'],
    ['TELEGRAM_CHAT_ID', '9876\r54'],
    ['CONTACT_EMAIL_TO', 'owner@example.com\n'],
    ['CONTACT_EMAIL_FROM', 'Mandrii\tStudio <contact@mandrii.com>'],
    ['CONTACT_EMAIL_FROM', 'Mandrii <contact@mandrii.com>\r\nBcc: x@example.com'],
    ['RESEND_API_KEY', 'key\u0000value'],
    ['RESEND_API_KEY', 'key\u007fvalue'],
  ])('%s with whitespace or a control character is named without its value', (name, value) => {
    const errors = errorsOf({ ...production, [name]: value });
    expect(errors).toEqual([`${name} must not contain whitespace or control characters.`]);
  });

  // The token goes into the Bot API URL path, so `/`, `?`, `#` or `%` would change the request.
  it.each(['123456', ':abc', '123456:', 'abc:def', '123456:abc/def', '123456:abc?x=1', '123456:abc#x', '123456:ab%2Fc', '12:34:56'])(
    'rejects TELEGRAM_BOT_TOKEN %j without quoting it',
    (TELEGRAM_BOT_TOKEN) => {
      expect(errorsOf({ ...production, TELEGRAM_BOT_TOKEN })).toEqual([
        'TELEGRAM_BOT_TOKEN must be digits, a colon, then letters, digits, "_" or "-", as BotFather gives it.',
      ]);
    },
  );

  it.each(['1:a', '123456789:AAF-x_yZ09abcdefghijklmnopqrstuvwxy'])('accepts TELEGRAM_BOT_TOKEN %j', (TELEGRAM_BOT_TOKEN) => {
    const result = readConfig({ ...production, TELEGRAM_BOT_TOKEN });
    expect(result.ok && result.config.contact.telegram?.botToken).toBe(TELEGRAM_BOT_TOKEN);
  });

  it('rejects CONTACT_EMAIL_TO "owner"', () => {
    expect(errorsOf({ ...production, CONTACT_EMAIL_TO: 'owner' })).toEqual(['CONTACT_EMAIL_TO must be an email address.']);
  });

  it.each(['Mandrii Studio', 'Mandrii <contact>', '<contact@mandrii.com>', 'Mandrii <contact@mandrii.com', ' contact@mandrii.com'])(
    'rejects CONTACT_EMAIL_FROM %j',
    (CONTACT_EMAIL_FROM) => {
      expect(errorsOf({ ...production, CONTACT_EMAIL_FROM })).toEqual([
        'CONTACT_EMAIL_FROM must be an email address, alone or as "Name <address>".',
      ]);
    },
  );

  it.each(['Name <a@b.co>', 'Mandrii Studio <contact@mandrii.com>', 'contact@mandrii.com'])(
    'accepts CONTACT_EMAIL_FROM %j',
    (CONTACT_EMAIL_FROM) => {
      const result = readConfig({ ...production, CONTACT_EMAIL_FROM });
      expect(result.ok && result.config.contact.email?.from).toBe(CONTACT_EMAIL_FROM);
    },
  );

  it('never quotes a key or token value in its errors', () => {
    const secrets = {
      TURNSTILE_SECRET_KEY: 'turnstile-s3cret value',
      RESEND_API_KEY: 'resend-s3cret\tvalue',
      TELEGRAM_BOT_TOKEN: '123:telegram-s3cret\nvalue',
    };
    const errors = errorsOf({ ...production, ...secrets, CONTACT_EMAIL_TO: 'owner', PORT: 'abc' });
    expect(errors.length).toBeGreaterThanOrEqual(5);
    const output = errors.join('\n');
    // Every secret value above holds "s3cret"; none of it may appear.
    expect(output).not.toContain('s3cret');
    expect(output).not.toContain('owner"');
  });
});
