import { readdir } from 'node:fs/promises';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { fakeApiPort } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

/** How many requests the fake API has seen for exactly this path and query. */
async function apiCalls(path: string, query = '') {
  const res = await fetch(`http://127.0.0.1:${fakeApiPort}/__requests`);
  const requests = (await res.json()) as RecordedRequest[];
  return requests.filter((r) => r.path === path && r.query === query).length;
}

/** How many results Next's cache holds on disk (all three test servers share one .next). */
async function cacheEntries() {
  const dir = new URL('../.next/cache/fetch-cache/', import.meta.url);
  return (await readdir(dir).catch(() => [])).length;
}

async function load(request: APIRequestContext, url: string) {
  expect((await request.get(url)).status()).toBe(200);
}

// Each probe is requested by no other test and linked from no page, and every next start
// clears the data cache first, so the first load is a cache miss.
test('the list: two loads within 60 s make one API request', async ({ request }) => {
  await load(request, '/?cursor=cache-probe');
  expect(await apiCalls('/posts', '?cursor=cache-probe')).toBe(1);

  await load(request, '/?cursor=cache-probe');
  expect(await apiCalls('/posts', '?cursor=cache-probe')).toBe(1);
});

test('slugs no post can have get 404 without adding cache entries', async ({ request }) => {
  // Each distinct slug would otherwise leave a file in Next's cache that nothing evicts.
  // (`.` and `..` are covered by unit tests: HTTP clients resolve them before sending.)
  const before = await cacheEntries();
  for (const slug of ['x'.repeat(150), 'y'.repeat(150), 'Hello-World', 'caf%C3%A9', 'a.b', 'hello--world']) {
    expect((await request.get(`/posts/${slug}`)).status(), slug).toBe(404);
  }
  expect(await cacheEntries()).toBe(before);
});

test('a post the API has no page for is cached as "not found": two loads, one request', async ({ request }) => {
  expect((await request.get('/posts/missing-probe')).status()).toBe(404);
  expect(await apiCalls('/posts/missing-probe')).toBe(1);

  expect((await request.get('/posts/missing-probe')).status()).toBe(404);
  expect(await apiCalls('/posts/missing-probe')).toBe(1);
});

test('a post: the page and its metadata share one request, and a second load makes none', async ({ request }) => {
  await load(request, '/posts/cache-probe');
  expect(await apiCalls('/posts/cache-probe')).toBe(1);

  await load(request, '/posts/cache-probe');
  expect(await apiCalls('/posts/cache-probe')).toBe(1);
});
