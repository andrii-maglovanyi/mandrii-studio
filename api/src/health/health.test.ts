import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { testStore } from '../testing/database.js';

describe('GET /health', () => {
  it('returns 200 {status: ok}', async () => {
    const app = buildApp({ store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual({ status: 'ok' });
  });
});
