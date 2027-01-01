import { request as httpRequest } from 'node:http';
import { expect, test } from '@playwright/test';
import { servers } from '../playwright.config.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';
import { sessionCookieHeader } from './session.ts';

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

// This worker's posts server: requests reach this worker's own studio and fake API, so the
// request-log checks below read the log they belong to.
const studio = new URL(servers.posts);

/** GET a path on this worker's posts server (or another) over loopback, signed in, with the given Host header. */
function getWithHost(host: string, { server = studio, path = '/', headers = {} }: { server?: URL; path?: string; headers?: Record<string, string> } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: server.hostname, port: server.port, path, headers: { host, cookie: sessionCookieHeader, ...headers } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('a request for another host name gets 421 with the security headers', async ({ request }) => {
  const before = (await recordedRequests(request)).length;
  const res = await getWithHost(`evil.example:${studio.port}`);

  expect(res.status).toBe(421);
  expect(res.headers['content-type']).toMatch(/^text\/plain/);
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['referrer-policy']).toBe('same-origin');
  expect(res.headers['x-frame-options']).toBe('DENY');
  expect(res.body).not.toContain('<');
  expect(await recordedRequests(request)).toHaveLength(before);
});

for (const name of ['127.0.0.1', 'localhost']) {
  test(`a request for ${name} is answered`, async ({ request }) => {
    const before = (await recordedRequests(request)).length;

    expect((await getWithHost(`${name}:${studio.port}`)).status).toBe(200);
    // It reached this worker's fake API, the one whose log the rejected-host test reads.
    expect(await listQueriesSince(request, before)).toEqual(['']);
  });
}

// A studio with STUDIO_HOST=MacBook-Pro.local (add-owner-login design.md §8).
test.describe('with STUDIO_HOST set', () => {
  const named = new URL(servers.named);

  for (const name of ['macbook-pro.local', 'MacBook-Pro.local', 'LOCALHOST']) {
    test(`a request for ${name} is answered`, async () => {
      expect((await getWithHost(`${name}:${named.port}`, { server: named })).status).toBe(200);
    });
  }

  for (const name of ['macbook-pro.local.evil.example', 'localhost.evil.example', '127.0.0.1.evil.example']) {
    test(`a request for ${name} gets 421`, async () => {
      expect((await getWithHost(`${name}:${named.port}`, { server: named })).status).toBe(421);
    });
  }

  test('a navigation to localhost goes to the Wi-Fi address, with its path and query', async () => {
    const res = await getWithHost(`localhost:${named.port}`, { server: named, path: '/posts/x?q=a', headers: { 'sec-fetch-mode': 'navigate' } });

    expect(res.status).toBe(307);
    expect(res.headers.location).toBe(`https://macbook-pro.local:${named.port}/posts/x?q=a`);
  });
});
