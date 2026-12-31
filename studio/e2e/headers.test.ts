import { expect } from '@playwright/test';
import { test } from './test.ts';
import { expectSecurityHeaders } from './security-headers.ts';

test('the list page sends the security headers and no X-Powered-By', async ({ request }) => {
  const res = await request.get('/');

  expect(res.status()).toBe(200);
  expectSecurityHeaders(res);
});

test('the 404 page sends the same headers', async ({ request }) => {
  const res = await request.get('/no-such-page');

  expect(res.status()).toBe(404);
  expectSecurityHeaders(res);
});
