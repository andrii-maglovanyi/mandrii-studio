import { describe, expect, it } from 'vitest';
import { readConfig } from './config.js';

describe('readConfig', () => {
  it('defaults to development on 127.0.0.1:3000 at level info', () => {
    expect(readConfig({})).toEqual({
      ok: true,
      config: { mode: 'development', port: 3000, host: '127.0.0.1', logLevel: 'info' },
    });
  });

  it('gives test mode the development defaults', () => {
    expect(readConfig({ NODE_ENV: 'test' })).toEqual({
      ok: true,
      config: { mode: 'test', port: 3000, host: '127.0.0.1', logLevel: 'info' },
    });
  });

  it('reads every variable', () => {
    expect(
      readConfig({ NODE_ENV: 'production', PORT: '8080', HOST: '0.0.0.0', LOG_LEVEL: 'debug' }),
    ).toEqual({
      ok: true,
      config: { mode: 'production', port: 8080, host: '0.0.0.0', logLevel: 'debug' },
    });
  });

  it('treats empty values as unset', () => {
    expect(readConfig({ NODE_ENV: '', PORT: '', HOST: '', LOG_LEVEL: '' })).toEqual({
      ok: true,
      config: { mode: 'development', port: 3000, host: '127.0.0.1', logLevel: 'info' },
    });
  });

  it('reads LOG_LEVEL in any letter case', () => {
    const result = readConfig({ LOG_LEVEL: 'WARN' });
    expect(result.ok && result.config.logLevel).toBe('warn');
  });

  it('rejects a HOST of only spaces', () => {
    expect(readConfig({ HOST: '  ' })).toEqual({ ok: false, errors: ['HOST must not be blank.'] });
  });

  it.each(['abc', '70000', '-1', '3.5', ' ', '1e3', '0x50', '3000.0', '+80', ' 80'])('rejects PORT %j', (PORT) => {
    expect(readConfig({ PORT })).toEqual({
      ok: false,
      errors: [`PORT must be an integer from 0 to 65535, got "${PORT}".`],
    });
  });

  it('rejects an unknown NODE_ENV, naming the allowed values', () => {
    expect(readConfig({ NODE_ENV: 'staging' })).toEqual({
      ok: false,
      errors: ['NODE_ENV must be one of development, production, test, got "staging".'],
    });
  });

  it('rejects an unknown LOG_LEVEL, naming the allowed values', () => {
    expect(readConfig({ LOG_LEVEL: 'verbose' })).toEqual({
      ok: false,
      errors: ['LOG_LEVEL must be one of fatal, error, warn, info, debug, trace, silent, got "verbose".'],
    });
  });

  it('reports every bad variable at once', () => {
    expect(readConfig({ PORT: 'abc', NODE_ENV: 'prod' })).toEqual({
      ok: false,
      errors: [
        'NODE_ENV must be one of development, production, test, got "prod".',
        'PORT must be an integer from 0 to 65535, got "abc".',
      ],
    });
  });

  it('requires PORT and HOST in production', () => {
    expect(readConfig({ NODE_ENV: 'production' })).toEqual({
      ok: false,
      errors: ['PORT is required in production.', 'HOST is required in production.'],
    });
  });

  it('treats an empty PORT as missing in production', () => {
    expect(readConfig({ NODE_ENV: 'production', PORT: '', HOST: '127.0.0.1' })).toEqual({
      ok: false,
      errors: ['PORT is required in production.'],
    });
  });
});
