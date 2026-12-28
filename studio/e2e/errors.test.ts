import { expect, test, type Page } from '@playwright/test';
import { servers } from '../playwright.config.ts';
import { failingTag, posts, secretDetail } from './fixtures.ts';
import { expectSecurityHeaders } from './security-headers.ts';

// The 404 and error pages' text arrives in the React payload, so these run with JavaScript.

async function expectBackLink(page: Page) {
  await expect(page.getByRole('main').getByRole('link', { name: 'Back to posts' })).toHaveAttribute('href', '/');
}

test('a post title link gets the 404 page until the post page exists', async ({ page }) => {
  await page.goto('/');
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith(`/posts/${posts.plans.id}`) && r.request().resourceType() === 'document'),
    page.getByRole('link', { name: 'Plans' }).click(),
  ]);

  expect(res.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  await expectBackLink(page);
});

const failures = [
  ['the API answers 500', `/?tag=${failingTag}`],
  ['the API is unreachable', `${servers.unreachable}/`],
] as const;

for (const [name, url] of failures) {
  test(`${name}: status 500 and the error page`, async ({ page }) => {
    const res = await page.goto(url);

    expect(res?.status()).toBe(500);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("The posts couldn't be loaded");
    await expectBackLink(page);
    const text = await page.locator('body').innerText();
    expect(text).not.toContain(secretDetail);
    expect(text).not.toContain('GET /studio/posts failed');
  });

  test(`${name}: the raw response holds no detail or stack, and has the security headers`, async ({ request }) => {
    const res = await request.get(url);
    const html = await res.text();

    expect(res.status()).toBe(500);
    expect(html).not.toContain(secretDetail);
    expect(html).not.toContain('GET /studio/posts failed');
    expect(html).not.toMatch(/\bat .+:\d+:\d+/);
    expectSecurityHeaders(res);
  });
}
