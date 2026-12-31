import { expect } from '@playwright/test';
import { test } from './test.ts';

// With JavaScript on, Next prefetches the links in view. A post page reads its post from
// the API on every visit, so prefetching every title in view would ask the API for each
// post the owner never opens: the title links don't prefetch. "Next page" is the last
// link on the page, after every title, so its prefetch shows that prefetching has run.
test('title links don’t prefetch the post pages', async ({ page }) => {
  const postRequests: string[] = [];
  page.on('request', (req) => {
    // /posts/new reads nothing from the API, so New post may prefetch it.
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/posts/') && path !== '/posts/new') postRequests.push(req.url());
  });
  const nextPagePrefetch = page.waitForRequest((req) => new URL(req.url()).searchParams.get('cursor') === 'long-2');

  await page.goto('/?tag=long');
  await nextPagePrefetch;

  expect(postRequests).toEqual([]);
});
