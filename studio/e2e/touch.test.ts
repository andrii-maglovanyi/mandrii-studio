import { expect, test, type Locator, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';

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

// The usability review of add-studio-post-editor saw a tapped toolbar button keep a highlight.
// After a tap the button has no hover fill and no focus ring; the browser's own tap highlight
// stays (e2e/styles.test.ts). improve-studio-editor-usability design.md §12.
test.describe('the phone toolbar after a tap', () => {
  test.use({ baseURL: servers.actions, viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true });
  test.beforeEach(async ({ request }) => {
    await request.post(`${fakeApi}/actions/__reset`);
  });

  test('a tapped Bold keeps no fill or outline', async ({ page }) => {
    await page.goto(`/posts/${posts.plans.id}`);
    await editorHydrated(page);
    await page.getByRole('textbox', { name: 'Body' }).tap();
    const bold = page.getByRole('toolbar', { name: 'Formatting' }).filter({ visible: true }).getByRole('button', { name: 'Bold' });

    await bold.tap();
    await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue(/\*\*bold text\*\*/);

    await expect.poll(() => bold.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    expect(await bold.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
  });
});

