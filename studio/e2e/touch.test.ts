import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './test.ts';

// 44 px targets on touch screens from 1024 px, such as a tablet in landscape
// (polish-studio-list design.md §6). With a mouse the laptop keeps its compact sizes.
const address = '/?status=draft&tag=go';

async function box(target: Locator) {
  const found = await target.boundingBox();
  expect(found, 'element has a box').not.toBeNull();
  return { width: found?.width ?? 0, height: found?.height ?? 0 };
}

function targets(page: Page) {
  const main = page.getByRole('main');
  return {
    statusLinks: page.getByRole('complementary').getByRole('navigation', { name: 'Status' }).getByRole('link'),
    search: main.getByRole('search').locator('label'),
    sortLinks: main.getByRole('table').getByRole('columnheader').getByRole('link'),
    removeTag: main.getByRole('link', { name: 'Remove tag' }),
    menuButton: main.getByRole('button', { name: 'Actions for Plans' }),
  };
}

test.describe('on a touch screen 1280 px wide', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test('the status links, search and sort headers are at least 44 px tall', async ({ page }) => {
    await page.goto(address);
    const { statusLinks, search, sortLinks } = targets(page);

    await expect(statusLinks).toHaveCount(3);
    for (const link of await statusLinks.all()) expect((await box(link)).height).toBeGreaterThanOrEqual(44);
    expect((await box(search)).height).toBeGreaterThanOrEqual(44);
    await expect(sortLinks).toHaveCount(2);
    for (const link of await sortLinks.all()) expect((await box(link)).height).toBeGreaterThanOrEqual(44);
  });

  test('Remove tag and the row menu buttons are at least 44 by 44 px', async ({ page }) => {
    await page.goto(address);
    const { removeTag, menuButton } = targets(page);

    for (const target of [removeTag, menuButton]) {
      const { width, height } = await box(target);
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('with a mouse 1280 px wide', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the row menu button stays 32 by 32 px and the search 38 px tall', async ({ page }) => {
    await page.goto(address);
    const { search, menuButton } = targets(page);

    expect(await box(menuButton)).toEqual({ width: 32, height: 32 });
    expect((await box(search)).height).toBe(38);
  });
});
