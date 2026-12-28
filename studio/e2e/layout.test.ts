import { expect, test } from '@playwright/test';
import { posts } from './fixtures.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';

test.use({ javaScriptEnabled: false });

test.describe('at 375 CSS pixels wide', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('nothing scrolls sideways, and each post shows its title, status, date and tags', async ({ page }) => {
    await page.goto('/?tag=long');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const long = page.locator('main ol > li').first();
    await expect(long.getByRole('link', { name: posts.long.title })).toBeInViewport();
    await expect(long.getByText('Draft', { exact: true })).toBeVisible();
    await expect(long.getByText('Updated 22 Dec 2026, 09:00')).toBeVisible();
    for (const tag of posts.long.tags) {
      await expect(long.getByRole('link', { name: tag.name })).toBeVisible();
    }
    const box = await long.boundingBox();
    expect(box?.width ?? Infinity).toBeLessThanOrEqual(375);
  });
});

test('the form, a tag and Next page work without JavaScript', async ({ page, request }) => {
  await page.goto('/');
  const before = (await recordedRequests(request)).length;

  await page.getByLabel('Status').selectOption({ label: 'Drafts' });
  await page.getByRole('button', { name: 'Show' }).click();
  await page.waitForLoadState();
  await page.locator('main ol > li').first().getByRole('link', { name: 'Go' }).click();
  await page.waitForLoadState();
  await page.getByRole('link', { name: 'Next page' }).click();
  await page.waitForLoadState();

  expect(await listQueriesSince(request, before)).toEqual(['?status=draft', '?status=draft&tag=go', '?status=draft&tag=go&cursor=walk-2']);
  await expect(page.locator('main ol > li')).toHaveText([/A very long title/]);
});
