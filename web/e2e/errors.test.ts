import { expect, test, type Page } from '@playwright/test';
import { servers } from '../playwright.config.ts';
import { failingCursor, secretDetail } from './fixtures.ts';

// The error page's text arrives in the React payload, so these run with JavaScript.
const failures = [
  ['the API answers 500', `${servers.posts}/?cursor=${failingCursor}`],
  ['the API is unreachable', `${servers.unreachable}/`],
] as const;

async function expectErrorPage(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("This page couldn't be loaded");
  await expect(page.getByRole('main').getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
}

for (const [name, url] of failures) {
  test(`${name}: status 500 and the error page, with no list`, async ({ page }) => {
    const res = await page.goto(url);

    expect(res?.status()).toBe(500);
    await expectErrorPage(page);
    await expect(page.locator('main article')).toHaveCount(0);
  });

  test(`${name}: the error page shows nothing from the error`, async ({ page }) => {
    await page.goto(url);
    await expectErrorPage(page);

    const text = await page.locator('body').innerText();
    expect(text).not.toContain(secretDetail);
    expect(text).not.toContain('GET /posts failed');
    expect(text).not.toMatch(/\bat .+:\d+:\d+/);
  });

  // Characterization of Next's production error boundary (design.md "TDD exceptions"):
  // the server body is empty, so this passes before error.tsx exists.
  test(`${name}: the raw response holds no detail, message or stack`, async ({ request }) => {
    const res = await request.get(url);
    const html = await res.text();

    expect(res.status()).toBe(500);
    expect(html).not.toContain(secretDetail);
    expect(html).not.toContain('GET /posts failed');
    expect(html).not.toMatch(/\bat .+:\d+:\d+/);
  });
}

test('404 and 500 statuses arrive in the first response, without JavaScript', async ({ request }) => {
  expect((await request.get('/posts/nope')).status()).toBe(404);
  expect((await request.get(`/?cursor=${failingCursor}`)).status()).toBe(500);
});
