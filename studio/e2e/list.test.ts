import { expect, test } from '@playwright/test';
import { posts } from './fixtures.ts';

test('the page has one h1, the language and the title', async ({ page }) => {
  const res = await page.goto('/');

  expect(res?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Posts · Mandrii Studio');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Posts');
  await expect(page.locator('h1')).toHaveCount(1);
});

test('drafts and published posts are listed in the API’s order, with status, tags and dates', async ({ page }) => {
  await page.goto('/');
  const rows = page.locator('main tbody tr');

  await expect(rows).toHaveCount(3);
  await expect(rows.locator('td:first-child')).toHaveText([/^Plans/, /^Hello/, /^Zebra/]);

  const plans = rows.nth(0);
  await expect(plans).toContainText('Draft');
  await expect(plans.getByRole('link', { name: 'Go' })).toBeVisible();
  await expect(plans.locator('time').first()).toHaveAttribute('datetime', posts.plans.updatedAt);

  const hello = rows.nth(1);
  await expect(hello).toContainText('Published');
  await expect(hello.getByRole('link')).toHaveText(['Go', 'Notes']);
  await expect(hello.locator('time')).toHaveCount(3);
});

// WebKit (Safari, VoiceOver) drops the list role from a list styled with list-style: none
// unless it is set explicitly. Chromium keeps it either way, so the attribute is checked.
test('the phone list keeps its list role', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('main ul[aria-label="Posts"]')).toHaveAttribute('role', 'list');
});

test('sorted by first publication, a never-published draft says so', async ({ page }) => {
  await page.goto('/?sort=publishedAt');
  const rows = page.locator('main tbody tr');

  await expect(rows.nth(0).locator('td').nth(4).locator('time')).toHaveAttribute('datetime', posts.hello.publishedAt);
  await expect(rows.nth(1).locator('td').nth(4)).toHaveText('Not published');
  await expect(rows.nth(1).locator('td').nth(4).locator('time')).toHaveCount(0);
});
