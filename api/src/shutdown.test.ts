import { EventEmitter } from 'node:events';
import { connect } from 'node:net';
import type { AddressInfo, Socket } from 'node:net';
import type { FastifyServerOptions } from 'fastify';
import { sql } from 'kysely';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createPostgresContactStore } from './contact/postgres-store.js';
import { closeDatabaseOnClose } from './db/database.js';
import { createPostgresPostStore } from './posts/postgres-store.js';
import { handleShutdown } from './shutdown.js';
import { captureLogs } from './testing/capture-logs.js';
import { contactOptions, fullContactConfig, storedMessages, useFakeServices, validContact } from './testing/contact-app.js';
import { resetDatabase, separateTestDatabase, testStore } from './testing/database.js';
import { waitFor } from './testing/wait-for.js';
import { testAuth } from './testing/auth.js';

/** An app with a `/slow` route that waits until `finish()` is called. */
async function appWithSlowRoute(logger?: FastifyServerOptions['logger']) {
  const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
  let finish = () => {};
  let started = () => {};
  const slowStarted = new Promise<void>((resolve) => (started = resolve));
  app.get('/slow', async () => {
    started();
    await new Promise<void>((resolve) => (finish = resolve));
    return { done: true };
  });
  // The server-side sockets, so a test can see how much a connection has received.
  const connections: Socket[] = [];
  app.server.on('connection', (socket: Socket) => connections.push(socket));
  await app.listen({ port: 0, host: '127.0.0.1' });
  const { port } = app.server.address() as AddressInfo;
  // Resolves once the server has closed every connection.
  const serverClosed = new Promise<void>((resolve) => app.server.once('close', () => resolve()));
  return { app, port, slowStarted, finish: () => finish(), connections, serverClosed };
}

describe('requests during shutdown', () => {
  it('lets the request in flight finish and answers the next one on its connection with a 503 problem', async () => {
    const { app, port, slowStarted, finish, connections } = await appWithSlowRoute();
    const socket = connect(port, '127.0.0.1');
    let received = '';
    socket.setEncoding('utf8').on('data', (chunk: string) => (received += chunk));
    const ended = new Promise<void>((resolve) => socket.once('close', () => resolve()));

    const slowRequest = 'GET /slow HTTP/1.1\r\nHost: test\r\n\r\n';
    const lateRequest = 'GET /health HTTP/1.1\r\nHost: test\r\nX-Request-Id: late-1\r\n\r\n';
    socket.write(slowRequest);
    await slowStarted;
    const closed = app.close();
    // The connection is busy, so close() keeps it open. A request sent on it
    // now arrives after shutdown has begun.
    socket.write(lateRequest);
    const total = slowRequest.length + lateRequest.length;
    await waitFor(() => connections.some((c) => c.bytesRead >= total), 'the server to receive the late request');
    finish();
    await closed;
    await ended;

    const [first, second] = received.split(/(?=HTTP\/1\.1 )/);
    expect(first).toMatch(/^HTTP\/1\.1 200 /);
    expect(first).toContain('{"done":true}');
    expect(second).toMatch(/^HTTP\/1\.1 503 /);
    expect(second).toMatch(/^content-type: application\/problem\+json/im);
    expect(second).toMatch(/^connection: close/im);
    expect(second).toMatch(/^x-request-id: late-1/im);
    expect(second).toContain('"requestId":"late-1"');
    expect(second).toContain('"status":503');
  });
});

/** Calls `exit` would have made, and a way to wait for the first one. */
function exitSpy() {
  const codes: number[] = [];
  let first: (code: number) => void = () => {};
  const exited = new Promise<number>((resolve) => (first = resolve));
  const exit = (code: number) => {
    codes.push(code);
    first(code);
  };
  return { exit, codes, exited };
}


describe('handleShutdown', () => {
  it('lets the request in flight finish, then exits 0', async () => {
    const { app, port, slowStarted, finish } = await appWithSlowRoute();
    const signals = new EventEmitter();
    const { exit, codes, exited } = exitSpy();
    handleShutdown(app, { signals, exit });

    const slow = fetch(`http://127.0.0.1:${port}/slow`);
    await slowStarted;
    signals.emit('SIGTERM');
    await waitFor(() => !app.server.listening, 'the server to stop listening');
    expect(codes).toEqual([]);
    finish();

    expect((await slow).status).toBe(200);
    expect(await exited).toBe(0);
  });

  it('refuses new connections once SIGTERM arrives', async () => {
    const { app, port, slowStarted, finish } = await appWithSlowRoute();
    const signals = new EventEmitter();
    const { exit, exited } = exitSpy();
    handleShutdown(app, { signals, exit });
    const slow = fetch(`http://127.0.0.1:${port}/slow`);
    await slowStarted;

    signals.emit('SIGTERM');
    await waitFor(() => !app.server.listening, 'the server to stop listening');
    const refused = await new Promise<string>((resolve) => {
      const socket = connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve('connected');
      });
      socket.once('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? 'error'));
    });

    expect(refused).toBe('ECONNREFUSED');
    finish();
    await slow;
    await exited;
  });

  it('exits 0 at once when nothing is in flight, logging the signal', async () => {
    const { logger, lines } = captureLogs();
    const { app } = await appWithSlowRoute(logger);
    const signals = new EventEmitter();
    const { exit, exited } = exitSpy();
    handleShutdown(app, { signals, exit });

    signals.emit('SIGINT');

    expect(await exited).toBe(0);
    expect(lines.map((line) => line.msg)).toEqual(expect.arrayContaining(['shutting down', 'shut down']));
    expect(lines.find((line) => line.msg === 'shutting down')).toMatchObject({ signal: 'SIGINT' });
  });

  it('logs a timeout and exits 1 when a request outlives the deadline', async () => {
    const { logger, errorLines } = captureLogs();
    const { app, port, slowStarted, finish, serverClosed } = await appWithSlowRoute(logger);
    const signals = new EventEmitter();
    const { exit, codes, exited } = exitSpy();
    handleShutdown(app, { signals, exit, timeoutMs: 100 });
    const slow = fetch(`http://127.0.0.1:${port}/slow`);
    await slowStarted;

    signals.emit('SIGTERM');

    expect(await exited).toBe(1);
    expect(errorLines()).toMatchObject([{ msg: 'shutdown timed out' }]);
    finish();
    await slow;
    await serverClosed;
    await new Promise((resolve) => setImmediate(resolve));
    expect(codes).toEqual([1]);
  });

  it('exits 1 at once on a second signal', async () => {
    const { app, port, slowStarted, finish, serverClosed } = await appWithSlowRoute();
    const signals = new EventEmitter();
    const { exit, codes, exited } = exitSpy();
    handleShutdown(app, { signals, exit });
    const slow = fetch(`http://127.0.0.1:${port}/slow`);
    await slowStarted;

    signals.emit('SIGTERM');
    await waitFor(() => !app.server.listening, 'the server to stop listening');
    signals.emit('SIGINT');

    expect(await exited).toBe(1);
    finish();
    await slow;
    await serverClosed;
    await new Promise((resolve) => setImmediate(resolve));
    expect(codes).toEqual([1]);
  });
});

describe('handleShutdown when close() fails', () => {
  it('logs shutdown failed and exits 1', async () => {
    const { logger, errorLines } = captureLogs();
    const app = buildApp({ auth: testAuth(),  logger, store: testStore() });
    await app.ready();
    // Stand-in for a failing onClose hook or plugin.
    Object.defineProperty(app, 'close', { value: () => Promise.reject(new Error('plugin would not close')) });
    const signals = new EventEmitter();
    const { exit, exited } = exitSpy();
    handleShutdown(app, { signals, exit });

    signals.emit('SIGTERM');

    expect(await exited).toBe(1);
    expect(errorLines()).toMatchObject([{ msg: 'shutdown failed', err: { message: 'plugin would not close' } }]);
  });
});

describe('database connections at shutdown', () => {
  it('lets a request in flight still query the database during close, then ends the pool', async () => {
    const db = separateTestDatabase({});
    const app = buildApp({ auth: testAuth(),  store: createPostgresPostStore(db) });
    closeDatabaseOnClose(app, db);
    let started = () => {};
    let finish = () => {};
    const slowStarted = new Promise<void>((resolve) => (started = resolve));
    app.get('/slow-query', async () => {
      started();
      await new Promise<void>((resolve) => (finish = resolve));
      const { rows } = await sql<{ one: number }>`SELECT 1 AS one`.execute(db);
      return rows[0];
    });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.server.address() as AddressInfo;

    const response = fetch(`http://127.0.0.1:${port}/slow-query`);
    await slowStarted;
    const closed = app.close();
    finish();

    const res = await response;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ one: 1 });
    await closed;
    await expect(sql`SELECT 1`.execute(db)).rejects.toThrow();
  });
});

// specs/api-lifecycle "Shutdown waits for notifications in progress".
describe('notifications at shutdown', () => {
  const fake = useFakeServices();
  beforeEach(resetDatabase);

  /** An app on a pool of its own, closed the way server.ts closes it. */
  function contactAppWithPool(notificationTimeoutMs: number, logger?: FastifyServerOptions['logger']) {
    const db = separateTestDatabase({});
    const app = buildApp({ auth: testAuth(), 
      logger,
      store: createPostgresPostStore(db),
      contact: contactOptions(fake(), {
        store: createPostgresContactStore(db),
        config: { turnstileSecretKey: fullContactConfig.turnstileSecretKey, email: fullContactConfig.email },
        notificationTimeoutMs,
      }),
    });
    closeDatabaseOnClose(app, db, { before: app.drainNotifications });
    return app;
  }

  it('lets an email in progress record its time before the pool closes, then exits 0', async () => {
    const { logger, lines } = captureLogs();
    fake().email.respond({ status: 200, json: { id: 'sent-late' }, delayMs: 1_000 });
    const app = contactAppWithPool(3_000, logger);
    const signals = new EventEmitter();
    const { exit, exited } = exitSpy();
    handleShutdown(app, { signals, exit });

    expect((await app.inject({ method: 'POST', url: '/contact', payload: validContact })).statusCode).toBe(202);
    await waitFor(() => fake().email.requests.length === 1, 'the email to be on its way');
    signals.emit('SIGTERM');

    expect(await exited).toBe(0);
    const [row] = await storedMessages();
    expect(row?.emailed_at).toBeInstanceOf(Date);
    expect(lines.filter((line) => Number(line.level) >= 40 && line.service !== undefined)).toEqual([]);
  });

  it('exits 1 when a notification outlives the shutdown deadline, leaving its time empty', async () => {
    const { logger, errorLines } = captureLogs();
    fake().email.respond('hang');
    const app = contactAppWithPool(5_000, logger);
    const signals = new EventEmitter();
    const { exit, exited } = exitSpy();
    handleShutdown(app, { signals, exit, timeoutMs: 200 });

    expect((await app.inject({ method: 'POST', url: '/contact', payload: validContact })).statusCode).toBe(202);
    await waitFor(() => fake().email.requests.length === 1, 'the email to be on its way');
    signals.emit('SIGTERM');

    expect(await exited).toBe(1);
    expect(errorLines()).toMatchObject([{ msg: 'shutdown timed out' }]);
    const [row] = await storedMessages();
    expect(row?.emailed_at).toBeNull();
    // Let the hanging call fail now, so the drain and the pool close finish.
    await fake().close();
    await app.drainNotifications();
  });
});
