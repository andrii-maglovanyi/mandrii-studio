import { expect, test } from '@playwright/test';

test.describe('without JavaScript', () => {
  // A post must be readable from the server's HTML alone (spec: "Server-rendered HTML").
  test.use({ javaScriptEnabled: false });

  test('a published post shows its title as the only h1, date, tags, body and a link home', async ({ page }) => {
    const res = await page.goto('/posts/hello-world');

    expect(res?.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText('Hello world');
    const article = page.locator('main article');
    await expect(article.locator('time')).toHaveAttribute('datetime', '2026-12-27T10:00:00.000Z');
    await expect(article.locator('time')).toHaveText('27 December 2026');
    await expect(article).toContainText('Go');
    await expect(article).toContainText('Hello from the first page of the site.');
    await expect(page.getByRole('main').getByRole('link', { name: 'All posts' })).toHaveAttribute('href', '/');
  });
});

test.describe('a post without a title, without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('is headed by its London publication date, shown once, with its tags and body below', async ({ page }) => {
    const res = await page.goto('/posts/untitled');

    expect(res?.status()).toBe(200);
    const heading = page.locator('h1');
    await expect(heading).toHaveCount(1);
    await expect(heading).toHaveText('27 December 2026');
    await expect(heading.locator('time')).toHaveAttribute('datetime', '2026-12-27T23:30:00.000Z');
    const article = page.locator('main article');
    await expect(article.getByText('27 December 2026')).toHaveCount(1);
    // The tags come right after the heading (no date line), then the body.
    await expect(article.locator('h1 + p')).toHaveText('Sea');
    await expect(article.locator('h1 + p + div')).toContainText('Went to the sea today.');
  });
});

// The 404 page's text arrives in the React payload, so these run with JavaScript.
for (const [name, slug] of [
  ['an unknown or unpublished post', 'nope'],
  ['a slug longer than the API accepts', 'a'.repeat(101)],
]) {
  test(`${name} gets the 404 page`, async ({ page }) => {
    const res = await page.goto(`/posts/${slug}`);

    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  });
}
