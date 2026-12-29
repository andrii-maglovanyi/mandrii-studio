import { expect, test } from '@playwright/test';
import { posts } from './fixtures.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';

test.describe('at 375 CSS pixels wide', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('nothing scrolls sideways, and each post shows its title (or date and slug), status, date and tags', async ({ page }) => {
    await page.goto('/?tag=long');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const shown = [
      { post: posts.long, name: posts.long.title, status: 'Draft', date: 'Updated 22 Dec 2026, 09:00' },
      { post: posts.untitledLong, name: 'Untitled: 23 December 2026', status: 'Draft', date: 'Updated 23 Dec 2026, 09:00' },
      { post: posts.hello, name: posts.hello.title, status: 'Published', date: 'Updated 27 Dec 2026, 23:30' },
    ];
    const items = page.locator('main ol > li');
    await expect(items).toHaveCount(shown.length);
    for (const [i, { post, name, status, date }] of shown.entries()) {
      const item = items.nth(i);
      // Three rows are taller than the screen: bring each one into view first.
      await item.scrollIntoViewIfNeeded();
      await expect(item.getByRole('link', { name })).toBeInViewport();
      if (post.title === null) await expect(item.getByText(post.slug)).toBeInViewport();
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

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('a status link, a tag and Next page still work', async ({ page, request }) => {
    await page.goto('/');
    const before = (await recordedRequests(request)).length;

    await page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: /^Drafts/ }).click();
    await page.waitForLoadState();
    await page.locator('main ol > li').first().getByRole('link', { name: 'Go' }).click();
    await page.waitForLoadState();
    await page.getByRole('link', { name: 'Next page' }).click();
    await page.waitForLoadState();

    expect(await listQueriesSince(request, before)).toEqual(['?status=draft', '?status=draft&tag=go', '?status=draft&tag=go&cursor=walk-2']);
    await expect(page.locator('main ol > li')).toHaveText([/A very long title/]);
  });
});

test('"First page" sits on the left and "Next page" on the right of the content', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const main = page.getByRole('main');
  /** The content box's left and right edges: main without its padding. */
  const contentEdges = () =>
    main.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return { left: box.left + parseFloat(style.paddingLeft), right: box.right - parseFloat(style.paddingRight) };
    });

  await page.goto('/?cursor=end');
  const firstOnly = await page.getByRole('link', { name: 'First page' }).boundingBox();
  expect((firstOnly?.x ?? Infinity) - (await contentEdges()).left).toBeLessThan(4);

  await page.goto('/?status=draft&tag=go');
  const next = await page.getByRole('link', { name: 'Next page' }).boundingBox();
  expect((await contentEdges()).right - ((next?.x ?? 0) + (next?.width ?? 0))).toBeLessThan(4);
});
