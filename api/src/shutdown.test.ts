import { EventEmitter } from 'node:events';
import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { FastifyServerOptions } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { handleShutdown } from './shutdown.js';
import { captureLogs } from './testing/capture-logs.js';

/** An app with a `/slow` route that waits until `finish()` is called. */
async function appWithSlowRoute(logger?: FastifyServerOptions['logger']) {
  const app = buildApp({ logger });
  let finish = () => {};
  let started = () => {};
  const slowStarted = new Promise<void>((resolve) => (started = resolve));
  app.get('/slow', async () => {
    started();
    await new Promise<void>((resolve) => (finish = resolve));
    return { done: true };
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const { port } = app.server.address() as AddressInfo;
  return { app, port, slowStarted, finish: () => finish() };
}

describe('requests during shutdown', () => {
  it('lets the request in flight finish and answers the next one on its connection with a 503 problem', async () => {
    const { app, port, slowStarted, finish } = await appWithSlowRoute();
    const socket = connect(port, '127.0.0.1');
    let received = '';
    socket.setEncoding('utf8').on('data', (chunk: string) => (received += chunk));
    const ended = new Promise<void>((resolve) => socket.once('close', () => resolve()));

    socket.write('GET /slow HTTP/1.1\r\nHost: test\r\n\r\n');
    await slowStarted;
    const closed = app.close();
    // The connection is busy, so close() keeps it open. A request sent on it
    // now arrives after shutdown has begun.
    socket.write('GET /health HTTP/1.1\r\nHost: test\r\nX-Request-Id: late-1\r\n\r\n');
    await new Promise((resolve) => setTimeout(resolve, 50));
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

const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

describe('handleShutdown', () => {
  it('lets the request in flight finish, then exits 0', async () => {
    const { app, port, slowStarted, finish } = await appWithSlowRoute();
    const signals = new EventEmitter();
    const { exit, codes, exited } = exitSpy();
    handleShutdown(app, { signals, exit });

    const slow = fetch(`http://127.0.0.1:${port}/slow`);
    await slowStarted;
    signals.emit('SIGTERM');
    await tick();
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
    await tick();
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
    const { app, port, slowStarted, finish } = await appWithSlowRoute(logger);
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
    await tick();
    expect(codes).toEqual([1]);
  });

  it('exits 1 at once on a second signal', async () => {
    const { app, port, slowStarted, finish } = await appWithSlowRoute();
    const signals = new EventEmitter();
    const { exit, codes, exited } = exitSpy();
    handleShutdown(app, { signals, exit });
    const slow = fetch(`http://127.0.0.1:${port}/slow`);
    await slowStarted;

    signals.emit('SIGTERM');
    await tick();
    signals.emit('SIGINT');

    expect(await exited).toBe(1);
    finish();
    await slow;
    await tick();
    expect(codes).toEqual([1]);
  });
});
