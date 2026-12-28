import { expect, test } from '@playwright/test';
import { failingCursor } from './fixtures.ts';

for (const [name, path, status] of [
  ['the home page', '/', 200],
  ['a 404 post page', '/posts/nope', 404],
  ['a 500 page', `/?cursor=${failingCursor}`, 500],
] as const) {
  test(`${name} sends nosniff and a referrer policy, and no X-Powered-By`, async ({ request }) => {
    const res = await request.get(path);
    const headers = res.headers();

    expect(res.status()).toBe(status);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['x-powered-by']).toBeUndefined();
  });
}
