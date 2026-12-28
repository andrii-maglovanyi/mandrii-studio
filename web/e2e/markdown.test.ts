import { expect, test } from '@playwright/test';
import { fakeApiPort } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

// The post body is rendered on the server; check it as a browser without JavaScript sees it.
test.use({ javaScriptEnabled: false });

test.beforeEach(async ({ page }) => {
  const res = await page.goto('/posts/markdown');
  expect(res?.status()).toBe(200);
});

/** The post's own content, so the page's Next.js scripts don't count. */
const body = (page: import('@playwright/test').Page) => page.locator('main article');

test('renders bold, lists, GFM tables, and ## as h3', async ({ page }) => {
  await expect(body(page).locator('strong')).toHaveText('bold');
  await expect(body(page).locator('ul > li')).toHaveText(['one', 'two']);
  await expect(body(page).locator('table td')).toHaveText(['1', '2']);
  await expect(body(page).locator('h3')).toHaveText('Heading');
});

test('drops raw HTML: no elements from it and none of it as text', async ({ page }) => {
  const text = await body(page).innerText();

  expect(text).toContain('hi bold end');
  expect(text).not.toContain('<script>');
  expect(text).not.toContain('alert(1)');
  expect(text).not.toContain('<b>');
  await expect(body(page).locator('script, b')).toHaveCount(0);
});

test('shows an unsafe link as plain text', async ({ page }) => {
  await expect(body(page).getByText('click', { exact: true })).toBeVisible();
  await expect(body(page).locator('a', { hasText: 'click' })).toHaveCount(0);
  for (const href of await body(page).locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))) {
    expect(href ?? '').not.toMatch(/^(javascript:|$)/);
  }
});

test('shows an image as its alt text and never fetches it', async ({ page }) => {
  await expect(body(page).locator('img')).toHaveCount(0);
  await expect(body(page)).toContainText('A diagram');
  const res = await fetch(`http://127.0.0.1:${fakeApiPort}/__requests`);
  const requests = (await res.json()) as RecordedRequest[];
  expect(requests.filter((r) => r.path === '/diagram.png')).toEqual([]);
});

test('shifts headings down one level, keeps ###### as h6, and leaves one h1', async ({ page }) => {
  await expect(body(page).locator('h2')).toHaveText('One');
  await expect(body(page).locator('h6')).toHaveText(['Five', 'Six']);
  await expect(page.locator('h1')).toHaveCount(1);
});
