import { expect, type Locator } from '@playwright/test';
import { test } from './test.ts';
import { posts } from './fixtures.ts';

// At 375 px: a 44 by 44 px area for everything you tap, in the list and in the sort
// sheet, and titles cut after two lines (upgrade-studio-post-list design.md §7).
test.use({ viewport: { width: 375, height: 812 } });

async function expectTappable(target: Locator, name: string) {
  const box = await target.boundingBox();
  expect(box, name).not.toBeNull();
  expect(box?.height ?? 0, `${name} height`).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0, `${name} width`).toBeGreaterThanOrEqual(44);
}

test('every control in the list and the sort sheet has a 44 by 44 px area', async ({ page }) => {
  await page.goto('/?status=draft&tag=go');
  const main = page.getByRole('main');

  for (const link of await main.getByRole('navigation', { name: 'Status' }).getByRole('link').all()) {
    await expectTappable(link, 'status tab');
  }
  await expectTappable(main.getByRole('searchbox', { name: 'Search posts' }), 'search field');
  await expectTappable(main.getByRole('link', { name: 'Remove tag' }), 'tag remove');
  await expectTappable(main.getByRole('link', { name: 'Next page' }), 'Next page');
  const sort = main.getByRole('button', { name: /^Sort:/ });
  await expectTappable(sort, 'sort button');

  await sort.click();
  for (const choice of await page.getByRole('dialog', { name: 'Sort by' }).getByRole('link').all()) {
    await expectTappable(choice, 'sort choice');
  }
});

test('a 200-character title is cut after two lines', async ({ page }) => {
  await page.goto('/?tag=rows');
  const title = page.getByRole('main').getByRole('list', { name: 'Posts' }).getByText(posts.longest.title, { exact: true });

  const { height, lineHeight } = await title.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    lineHeight: parseFloat(getComputedStyle(el).lineHeight),
  }));
  expect(height).toBeLessThanOrEqual(2 * lineHeight + 1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('each title links to its editor, an untitled post by its date', async ({ page }) => {
  await page.goto('/?tag=untitled');
  const list = page.getByRole('list', { name: 'Posts' });

  await expect(list.getByRole('link', { name: 'Untitled: 27 December 2026' })).toHaveAttribute('href', `/posts/${posts.untitledDraft.id}`);
  await page.goto('/');
  await expect(list.getByRole('link', { name: 'Plans', exact: true })).toHaveAttribute('href', `/posts/${posts.plans.id}`);
});
