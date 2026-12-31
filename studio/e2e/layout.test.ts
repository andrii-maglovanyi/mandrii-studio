import { expect } from '@playwright/test';
import { test } from './test.ts';
import { posts } from './fixtures.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';

test.describe('at 375 CSS pixels wide', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('nothing scrolls sideways, and each post shows its title (or date), status and date, without tags', async ({ page }) => {
    await page.goto('/?tag=long');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const shown = [
      { post: posts.long, name: posts.long.title, status: 'Draft' },
      { post: posts.untitledLong, name: '23 December 2026', status: 'Draft' },
      { post: posts.hello, name: posts.hello.title, status: 'Published' },
    ];
    const rows = page.getByRole('main').getByRole('list', { name: 'Posts' }).locator('> li');
    await expect(rows).toHaveCount(shown.length);
    for (const [i, { post, name, status }] of shown.entries()) {
      const row = rows.nth(i);
      await row.scrollIntoViewIfNeeded();
      await expect(row.getByText(name, { exact: true })).toBeInViewport();
      await expect(row.getByText(status, { exact: true })).toBeVisible();
      // A draft shows its update, a published post its publication, unlabelled.
      await expect(row).toContainText(status === 'Draft' ? 'Draft · Updated ' : 'Published · ');
      if (status === 'Published') await expect(row).not.toContainText('Updated');
      // No tag links: the only link is the title, to the post's editor.
      await expect(row.getByRole('link')).toHaveCount(1);
      await expect(row.getByRole('link')).toHaveAttribute('href', `/posts/${post.id}`);
      const box = await row.boundingBox();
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
    await page.locator('main tbody tr').first().getByRole('link', { name: 'Go' }).click();
    await page.waitForLoadState();
    await page.getByRole('link', { name: 'Next page' }).click();
    await page.waitForLoadState();

    expect(await listQueriesSince(request, before)).toEqual(['?status=draft', '?status=draft&tag=go', '?status=draft&tag=go&cursor=walk-2']);
    await expect(page.locator('main tbody tr')).toHaveText([/A very long title/]);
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
