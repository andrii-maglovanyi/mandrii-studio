import { request as httpRequest } from 'node:http';
import { expect } from '@playwright/test';
import { test } from './test.ts';
import { recordedRequests } from './requests.ts';

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** GET / on the 3200 server over loopback, with the given Host header. */
function getWithHost(host: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port: 3200, path: '/', headers: { host } }, (res) => {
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
  const res = await getWithHost('evil.example:3200');

  expect(res.status).toBe(421);
  expect(res.headers['content-type']).toMatch(/^text\/plain/);
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['referrer-policy']).toBe('same-origin');
  expect(res.headers['x-frame-options']).toBe('DENY');
  expect(res.body).not.toContain('<');
  expect(await recordedRequests(request)).toHaveLength(before);
});

for (const host of ['127.0.0.1:3200', 'localhost:3200']) {
  test(`a request for ${host} is answered`, async () => {
    expect((await getWithHost(host)).status).toBe(200);
  });
}
