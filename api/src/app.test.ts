import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { testAuth } from './testing/auth.js';
import { testStore } from './testing/database.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('buildApp', () => {
  it('refuses the test authentication bypass in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => buildApp({ store: testStore(), auth: testAuth() })).toThrow('authenticateRequest is for tests only');
  });

  it('accepts it outside production', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const app = buildApp({ store: testStore(), auth: testAuth() });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    await app.close();
  });
});
