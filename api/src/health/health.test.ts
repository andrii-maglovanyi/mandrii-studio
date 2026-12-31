import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { createDatabase } from '../db/database.js';
import { createPostgresPostStore } from '../posts/postgres-store.js';
import { testStore } from '../testing/database.js';
import { testAuth } from '../testing/auth.js';

describe('GET /health', () => {
  it('returns 200 {status: ok}', async () => {
    const app = buildApp({ auth: testAuth(),  store: testStore() });

    const res = await app.inject({ method: 'GET', url: '/health' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('answers 200 within 1 s while the database never answers', async () => {
    // Liveness must not depend on the database: a host that restarts the API
    // because the database is down fixes nothing (api-health spec).
    const silent = net.createServer(() => {});
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const { port } = silent.address() as net.AddressInfo;
    const db = createDatabase(`postgres://mandrii:pw@127.0.0.1:${port}/silent_test`);
    try {
      const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(db) });
      const started = Date.now();

      const res = await app.inject({ method: 'GET', url: '/health' });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ status: 'ok' });
      expect(Date.now() - started).toBeLessThan(1_000);
    } finally {
      await db.destroy();
      silent.close();
    }
  });
});
