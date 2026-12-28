import { expect, test, type APIRequestContext } from '@playwright/test';
import { fakeApiPort } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

// After the 60-second cache window, a post's page must follow what the API now says
// (spec: "API data is cached briefly"). The fake API changes its answer for these posts
// after the first request: unpublished (404), edited (new body), or broken (500).
// This test waits past the window, so it takes a little over a minute.
test.describe.configure({ timeout: 150_000 });

async function apiCalls(path: string) {
  const res = await fetch(`http://127.0.0.1:${fakeApiPort}/__requests`);
  return ((await res.json()) as RecordedRequest[]).filter((r) => r.path === path).length;
}

async function body(request: APIRequestContext, slug: string) {
  const res = await request.get(`/posts/${slug}`);
  return { status: res.status(), html: await res.text() };
}

/** Requests the page until `check` holds; stale-while-revalidate may need a second request. */
async function eventually(request: APIRequestContext, slug: string, check: (r: { status: number; html: string }) => boolean) {
  await expect.poll(async () => check(await body(request, slug)), { timeout: 15_000, intervals: [500] }).toBe(true);
}

test('after the cache window, an unpublished post 404s, an edit shows, and an API failure keeps the old post', async ({ request }) => {
  for (const slug of ['unpublished', 'edited', 'api-breaks']) {
    const first = await body(request, slug);
    expect(first.status, slug).toBe(200);
    expect(first.html, slug).toContain('The first version.');
  }

  await new Promise((resolve) => setTimeout(resolve, 62_000));

  await eventually(request, 'unpublished', (r) => r.status === 404);
  await eventually(request, 'edited', (r) => r.status === 200 && r.html.includes('The second version.'));

  // The API now answers 500 for this post. A refresh must really be tried (and fail),
  // and the cached post must go on being served.
  await body(request, 'api-breaks');
  await expect.poll(() => apiCalls('/posts/api-breaks'), { timeout: 15_000, intervals: [500] }).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < 5; i++) {
    const r = await body(request, 'api-breaks');
    expect(r.status).toBe(200);
    expect(r.html).toContain('The first version.');
  }
});
