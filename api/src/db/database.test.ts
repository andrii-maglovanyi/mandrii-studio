import { randomUUID } from 'node:crypto';
import net from 'node:net';
import { sql } from 'kysely';
import { afterEach, describe, expect, it } from 'vitest';
import { waitFor } from '../testing/wait-for.js';
import { separateTestDatabase, testDatabase, testDatabaseUrl } from '../testing/database.js';
import { freezableProxy } from '../testing/freezable-proxy.js';
import { createDatabase, createMigrationDatabase } from './database.js';

const toClose: { destroy(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(toClose.splice(0).map((db) => db.destroy()));
});

describe('createDatabase', () => {
  it('runs queries on the test database', async () => {
    const { rows } = await sql<{ one: number }>`SELECT 1 AS one`.execute(testDatabase());
    expect(rows).toEqual([{ one: 1 }]);
  });

  it('cancels a query that runs longer than the statement timeout, with code 57014', async () => {
    const db = separateTestDatabase({ statementTimeoutMs: 200 });
    toClose.push(db);
    const started = Date.now();
    await expect(sql`SELECT pg_sleep(1)`.execute(db)).rejects.toMatchObject({ code: '57014' });
    expect(Date.now() - started).toBeLessThan(900);
  });

  it('gives up connecting to a server that never answers within the connection timeout', async () => {
    const silent = net.createServer(() => {
      // Accept and say nothing, like a firewall that drops replies.
    });
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const { port } = silent.address() as net.AddressInfo;
    const db = createDatabase(`postgres://mandrii:pw@127.0.0.1:${port}/never_test`, { connectionTimeoutMs: 300 });
    try {
      const started = Date.now();
      await expect(sql`SELECT 1`.execute(db)).rejects.toThrow(/timeout/i);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally {
      await db.destroy();
      silent.close();
    }
  });

  it('names its sessions mandrii-api in pg_stat_activity', async () => {
    const db = createDatabase(testDatabaseUrl());
    toClose.push(db);
    const { rows } = await sql<{ name: string }>`SELECT current_setting('application_name') AS name`.execute(db);
    expect(rows).toEqual([{ name: 'mandrii-api' }]);
  });

  it('reports an idle connection the server ended, and the next query still works', async () => {
    const applicationName = `pool-error-${randomUUID()}`;
    const errors: Error[] = [];
    const db = separateTestDatabase({ applicationName, onPoolError: (error) => errors.push(error) });
    toClose.push(db);
    await sql`SELECT 1`.execute(db); // leaves one idle connection in the pool

    await sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = ${applicationName}`.execute(
      testDatabase(),
    );

    await waitFor(() => errors.length > 0, 'the pool to report the ended connection');
    expect(errors[0]?.message).toMatch(/terminat/i);
    const { rows } = await sql<{ one: number }>`SELECT 1 AS one`.execute(db);
    expect(rows).toEqual([{ one: 1 }]);
  });
});

describe('a connection that stops answering mid-query', () => {
  it('is discarded after the query timeout, so the next query gets a new connection', async () => {
    const proxy = await freezableProxy(testDatabaseUrl());
    // One connection, so a stuck one would be handed out again.
    const db = createDatabase(proxy.url, { queryTimeoutMs: 300, max: 1 });
    try {
      await sql`SELECT 1`.execute(db);
      proxy.freeze();
      await expect(sql`SELECT 1`.execute(db)).rejects.toThrow('Query read timeout');
      proxy.thaw();

      const { rows } = await sql<{ one: number }>`SELECT 1 AS one`.execute(db);

      expect(rows).toEqual([{ one: 1 }]);
      expect(proxy.connections()).toBe(2);
    } finally {
      await db.destroy();
      await proxy.close();
    }
  });
});

describe('API pool defaults', () => {
  it('has a 5 s statement timeout', async () => {
    const db = createDatabase(testDatabaseUrl());
    toClose.push(db);
    const { rows } = await sql<{ value: string }>`SELECT current_setting('statement_timeout') AS value`.execute(db);
    expect(rows).toEqual([{ value: '5s' }]);
  });

  it('gives up connecting after about 3 s, and on a silent connection after about 6 s', { timeout: 15_000 }, async () => {
    const silent = net.createServer(() => {});
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const { port } = silent.address() as net.AddressInfo;
    const proxy = await freezableProxy(testDatabaseUrl());
    const unreachable = createDatabase(`postgres://mandrii:pw@127.0.0.1:${port}/never_test`);
    const stalled = createDatabase(proxy.url);
    const elapsed = async (run: () => Promise<unknown>) => {
      const started = Date.now();
      await run().catch(() => {});
      return Date.now() - started;
    };
    try {
      await sql`SELECT 1`.execute(stalled);
      proxy.freeze();
      const [connect, query] = await Promise.all([
        elapsed(() => sql`SELECT 1`.execute(unreachable)),
        elapsed(() => sql`SELECT 1`.execute(stalled)),
      ]);
      expect(connect).toBeGreaterThan(2_500);
      expect(connect).toBeLessThan(4_500);
      expect(query).toBeGreaterThan(5_500);
      expect(query).toBeLessThan(7_500);
    } finally {
      await Promise.all([unreachable.destroy(), stalled.destroy()]);
      await proxy.close();
      silent.close();
    }
  });
});

describe('createMigrationDatabase', () => {
  it('reports an idle connection the server ended instead of crashing', async () => {
    const errors: Error[] = [];
    const db = createMigrationDatabase(testDatabaseUrl(), { onPoolError: (error) => errors.push(error) });
    toClose.push(db);
    await sql`SELECT 1`.execute(db);

    await sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'mandrii-migrate'`.execute(
      testDatabase(),
    );

    await waitFor(() => errors.length > 0, 'the migration pool to report the ended connection');
    expect(errors[0]?.message).toMatch(/terminat/i);
  });

  it('has no statement timeout, a 5 s lock timeout and its own application name', async () => {
    const db = createMigrationDatabase(testDatabaseUrl());
    toClose.push(db);
    const { rows } = await sql<{ statement: string; lock: string; name: string }>`
      SELECT current_setting('statement_timeout') AS statement,
             current_setting('lock_timeout') AS lock,
             current_setting('application_name') AS name`.execute(db);
    expect(rows).toEqual([{ statement: '0', lock: '5s', name: 'mandrii-migrate' }]);
  });
});

describe('test environment', () => {
  it('hides DATABASE_URL from tests', () => {
    expect(process.env.DATABASE_URL).toBeUndefined();
  });
});
