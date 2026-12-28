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

    const shown = [
      { post: posts.long, status: 'Draft', date: 'Updated 22 Dec 2026, 09:00' },
      { post: posts.hello, status: 'Published', date: 'Updated 27 Dec 2026, 23:30' },
    ];
    const items = page.locator('main ol > li');
    await expect(items).toHaveCount(shown.length);
    for (const [i, { post, status, date }] of shown.entries()) {
      const item = items.nth(i);
      await expect(item.getByRole('link', { name: post.title })).toBeInViewport();
      await expect(item.getByText(status, { exact: true })).toBeVisible();
      await expect(item.getByText(date)).toBeVisible();
      for (const tag of post.tags) {
        await expect(item.getByRole('link', { name: tag.name })).toBeVisible();
      }
      const box = await item.boundingBox();
      expect(box?.width ?? Infinity, post.slug).toBeLessThanOrEqual(375);
    }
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

test('"First page" sits on the left and "Next page" on the right', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const main = page.getByRole('main');

  await page.goto('/?cursor=end');
  const left = (await main.boundingBox())?.x ?? 0;
  const firstOnly = await page.getByRole('link', { name: 'First page' }).boundingBox();
  expect((firstOnly?.x ?? Infinity) - left).toBeLessThan(40);

  await page.goto('/?status=draft&tag=go');
  const mainBox = await main.boundingBox();
  const next = await page.getByRole('link', { name: 'Next page' }).boundingBox();
  const right = (mainBox?.x ?? 0) + (mainBox?.width ?? 0);
  expect(right - ((next?.x ?? 0) + (next?.width ?? 0))).toBeLessThan(40);
});
