import { describe, expect, it } from 'vitest';
import { readServerConfig } from './config.js';

describe('readServerConfig', () => {
  it('defaults to 127.0.0.1:3000', () => {
    expect(readServerConfig({})).toEqual({ port: 3000, host: '127.0.0.1' });
  });

  it('reads PORT and HOST', () => {
    expect(readServerConfig({ PORT: '8080', HOST: '0.0.0.0' })).toEqual({ port: 8080, host: '0.0.0.0' });
  });

  it('treats an empty PORT as unset instead of port 0', () => {
    expect(readServerConfig({ PORT: '' })).toEqual({ port: 3000, host: '127.0.0.1' });
  });

  it('treats an empty HOST as unset instead of all interfaces', () => {
    expect(readServerConfig({ HOST: '' })).toEqual({ port: 3000, host: '127.0.0.1' });
  });

  it.each(['abc', '70000', '-1', '3.5'])('rejects PORT %j', (PORT) => {
    expect(() => readServerConfig({ PORT })).toThrow(`PORT must be an integer from 0 to 65535, got "${PORT}".`);
  });
});
