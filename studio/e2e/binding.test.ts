import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { expect } from '@playwright/test';
import { test } from './test.ts';

const port = 3200;

/** The error code of a TCP connection to host:port, or 'connected'. */
function tryConnect(host: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 2_000 });
    socket.once('connect', () => {
      socket.destroy();
      resolve('connected');
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve('timeout');
    });
    socket.once('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? error.message));
  });
}

/** Every address of this machine that isn't loopback, plus IPv6 loopback. */
function otherAddresses(): string[] {
  const external = Object.values(networkInterfaces())
    .flat()
    .flatMap((info) => (info !== undefined && !info.internal && info.family === 'IPv4' ? [info.address] : []));
  // Next binds a dual-stack wildcard without -H, so ::1 tells the two binds apart on
  // every machine, also one with no network.
  return ['::1', ...external];
}

test('the studio answers on 127.0.0.1', async ({ request }) => {
  expect((await request.get(`http://127.0.0.1:${port}/`)).status()).toBe(200);
});

test('the studio refuses connections on every other address', async () => {
  const hosts = otherAddresses();
  const results = await Promise.all(hosts.map((host) => tryConnect(host)));

  expect(hosts.length).toBeGreaterThan(0);
  hosts.forEach((host, i) => expect(results[i], host).toBe('ECONNREFUSED'));
});
