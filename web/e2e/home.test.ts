import { expect, test } from '@playwright/test';

// Successful pages must work from the server's HTML alone (spec: "Pages are rendered on the server").
test.use({ javaScriptEnabled: false });

test('the home page has an English document, the site title and one h1', async ({ page }) => {
  const res = await page.goto('/');

  expect(res?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Mandrii');
  await expect(page.locator('h1')).toHaveCount(1);
});
