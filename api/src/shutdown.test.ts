import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

/** An app with a `/slow` route that waits until `finish()` is called. */
async function appWithSlowRoute() {
  const app = buildApp();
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
