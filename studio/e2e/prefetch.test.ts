import { expect, test } from '@playwright/test';

// With JavaScript on, Next prefetches the links in view. /posts/{id} is a 404 until the
// editor exists, so the title links must not prefetch it. "Next page" is the last link
// on the page, after every title, so its prefetch shows that prefetching has run.
test('title links don’t prefetch the post pages', async ({ page }) => {
  const postRequests: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.startsWith('/posts/')) postRequests.push(req.url());
  });
  const nextPagePrefetch = page.waitForRequest((req) => new URL(req.url()).searchParams.get('cursor') === 'long-2');

  await page.goto('/?tag=long');
  await nextPagePrefetch;

  expect(postRequests).toEqual([]);
});
