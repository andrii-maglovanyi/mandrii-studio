import { expect, test, type APIRequestContext } from '@playwright/test';
import { fakeApiPort } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

/** How many requests the fake API has seen for exactly this path and query. */
async function apiCalls(path: string, query = '') {
  const res = await fetch(`http://127.0.0.1:${fakeApiPort}/__requests`);
  const requests = (await res.json()) as RecordedRequest[];
  return requests.filter((r) => r.path === path && r.query === query).length;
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

test('a post: the page and its metadata share one request, and a second load makes none', async ({ request }) => {
  await load(request, '/posts/cache-probe');
  expect(await apiCalls('/posts/cache-probe')).toBe(1);

  await load(request, '/posts/cache-probe');
  expect(await apiCalls('/posts/cache-probe')).toBe(1);
});
