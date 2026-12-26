import { describe, expect, it } from 'vitest';
import { readConfig } from './config.js';

// Every valid configuration needs a database URL (api-lifecycle spec).
const withDb = { DATABASE_URL: 'postgres://mandrii:pw@127.0.0.1:5432/mandrii' };
const databaseUrl = withDb.DATABASE_URL;

describe('readConfig', () => {
  it('defaults to development on 127.0.0.1:3000 at level info', () => {
    expect(readConfig(withDb)).toEqual({
      ok: true,
      config: { mode: 'development', port: 3000, host: '127.0.0.1', logLevel: 'info', databaseUrl },
    });
  });

  it('gives test mode the development defaults', () => {
    expect(readConfig({ ...withDb, NODE_ENV: 'test' })).toEqual({
      ok: true,
      config: { mode: 'test', port: 3000, host: '127.0.0.1', logLevel: 'info', databaseUrl },
    });
  });

  it('reads every variable', () => {
    expect(
      readConfig({ ...withDb, NODE_ENV: 'production', PORT: '8080', HOST: '0.0.0.0', LOG_LEVEL: 'debug' }),
    ).toEqual({
      ok: true,
      config: { mode: 'production', port: 8080, host: '0.0.0.0', logLevel: 'debug', databaseUrl },
    });
  });

  it('treats empty values as unset', () => {
    expect(readConfig({ ...withDb, NODE_ENV: '', PORT: '', HOST: '', LOG_LEVEL: '' })).toEqual({
      ok: true,
      config: { mode: 'development', port: 3000, host: '127.0.0.1', logLevel: 'info', databaseUrl },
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
    expect(readConfig({ ...withDb, NODE_ENV: 'production' })).toEqual({
      ok: false,
      errors: ['PORT is required in production.', 'HOST is required in production.'],
    });
  });

  it.each(['development', 'test', 'production'])('requires DATABASE_URL in %s', (NODE_ENV) => {
    const result = readConfig({ NODE_ENV, PORT: '3000', HOST: '127.0.0.1' });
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
    expect(readConfig({ ...withDb, NODE_ENV: 'production', PORT: '', HOST: '127.0.0.1' })).toEqual({
      ok: false,
      errors: ['PORT is required in production.'],
    });
  });
});
