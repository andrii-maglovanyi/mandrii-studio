import { expect, test, type Page } from '@playwright/test';

// The list at larger text (polish-studio-list design.md §4, §5). The browser's text-size
// setting is the root font size; media queries don't follow it, so the window's layout
// stays and only the content grows, as the 2026-12-29 audit measured.
async function setTextSize(page: Page, percent: number) {
  await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
}

function table(page: Page) {
  return page.getByRole('main').getByRole('table');
}

function compactRows(page: Page) {
  return page.getByRole('main').getByRole('list', { name: 'Posts' });
}

function sortButton(page: Page) {
  return page.getByRole('main').getByRole('button', { name: /^Sort:/ });
}

/** The width of `main`'s content box, the box the list's container query measures. */
function contentWidth(page: Page) {
  return page.locator('main').evaluate((main) => {
    const style = getComputedStyle(main);
    return main.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
  });
}

/** Resizes the window until `main`'s content box is `width` CSS pixels wide. */
async function sizeContentTo(page: Page, width: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await contentWidth(page);
    if (current === width) return;
    const viewport = page.viewportSize() ?? { width: 1164, height: 800 };
    await page.setViewportSize({ width: viewport.width + (width - current), height: viewport.height });
  }
  expect(await contentWidth(page)).toBe(width);
}

async function expectNoSidewaysScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
}

// 39 rem (Title 16, Status 7.5, Date 12.5, the menu 3) at 150% text is 936 px: the one
// text size where a window between 1024 and 1280 px puts the content box on either side
// of it (add-studio-date-column design.md §6).
test.describe('at 150% text, the table needs 39 rem (936 px) of list width', () => {
  test.use({ viewport: { width: 1194, height: 800 } });

  test('1 px short of it the list is compact rows with the sort button', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 150);

    await sizeContentTo(page, 935);

    await expect(table(page)).toBeHidden();
    await expect(compactRows(page)).toBeVisible();
    await expect(sortButton(page)).toBeVisible();
  });

  test('at exactly that width it is the table, with a Title column of at least 16 rem', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 150);

    await sizeContentTo(page, 936);
    expect(page.viewportSize()?.width ?? 0).toBeLessThan(1280);

    await expect(table(page)).toBeVisible();
    await expect(compactRows(page)).toBeHidden();
    await expect(sortButton(page)).toBeHidden();
    const title = await table(page).getByRole('columnheader', { name: /^Title/ }).boundingBox();
    expect(title?.width ?? 0).toBeGreaterThanOrEqual(384);
  });

  test('the longest date, "Updated 59 minutes ago", fits its cell on one line', async ({ page }) => {
    await page.goto('/?tag=recent');
    await setTextSize(page, 150);
    await sizeContentTo(page, 936);

    const cell = table(page).locator('tbody tr').nth(2).locator('td').nth(2);
    await expect(cell).toHaveText(/^Updated 59 minutes ago,/);
    const { scroll, client, lines } = await cell.evaluate((td) => {
      const time = td.querySelector('time');
      const lineHeight = Number.parseFloat(getComputedStyle(td).lineHeight);
      return { scroll: td.scrollWidth, client: td.clientWidth, lines: Math.round((time?.getBoundingClientRect().height ?? 0) / lineHeight) };
    });
    expect(scroll).toBeLessThanOrEqual(client);
    expect(lines).toBe(1);
  });
});

test.describe('at 200% text, 1024 px wide', () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test('the list is compact rows: every title shows, and nothing scrolls sideways', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 200);

    await expect(table(page)).toBeHidden();
    await expect(sortButton(page)).toBeVisible();
    const items = compactRows(page).getByRole('listitem');
    await expect(items).toHaveCount(3);
    for (const title of ['Plans', 'Hello', 'Zebra']) {
      const box = await items.filter({ hasText: title }).getByText(title, { exact: true }).boundingBox();
      expect(box?.width ?? 0, title).toBeGreaterThan(0);
    }
    await expectNoSidewaysScroll(page);
  });

  test('a row’s menu opens as the bottom sheet', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 200);

    await page.getByRole('button', { name: 'Actions for Hello' }).filter({ visible: true }).click();

    await expect(page.getByRole('dialog', { name: 'Hello' })).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);
  });
});

test.describe('at default text', () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test('1024 px shows the table with a Title column of at least 256 px', async ({ page }) => {
    await page.goto('/');

    await expect(table(page)).toBeVisible();
    const title = await table(page).getByRole('columnheader', { name: /^Title/ }).boundingBox();
    expect(title?.width ?? 0).toBeGreaterThanOrEqual(256);
  });
});

test.describe('at 200% text on a 375 px phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('nothing scrolls sideways; the status tabs scroll in their own row to Published', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 200);

    await expectNoSidewaysScroll(page);
    const tabs = page.getByRole('navigation', { name: 'Status' }).getByRole('list');
    const { scroll, client } = await tabs.evaluate((list) => ({ scroll: list.scrollWidth, client: list.clientWidth }));
    expect(scroll).toBeGreaterThan(client);
    const published = page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: /^Published/ });
    await published.scrollIntoViewIfNeeded();
    // 0.99: the tab's box ends a fraction of a pixel past the row at 200%.
    await expect(published).toBeInViewport({ ratio: 0.99 });
    await expectNoSidewaysScroll(page);
  });

  // Impeccable audit (add-owner-login tasks 5.2): the Account menu's 13 rem minimum is 416 px at 200%.
  test('the open Account menu fits the screen: nothing scrolls sideways and Sign out is in view', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 200);

    await page.getByRole('button', { name: 'Account' }).filter({ visible: true }).click();
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
    const box = await menu.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(375);
    await expectNoSidewaysScroll(page);
  });

  test('the search keeps room for its placeholder, and the sort button goes under it', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 200);

    const field = page.getByRole('searchbox', { name: 'Search posts' });
    const placeholderWidth = await field.evaluate((input) => {
      const context = document.createElement('canvas').getContext('2d');
      if (context === null) return Number.POSITIVE_INFINITY;
      context.font = getComputedStyle(input).font;
      return context.measureText((input as HTMLInputElement).placeholder).width;
    });
    const fieldBox = await field.boundingBox();
    expect(fieldBox?.width ?? 0).toBeGreaterThanOrEqual(placeholderWidth);
    const sortBox = await sortButton(page).boundingBox();
    expect(sortBox?.y ?? 0).toBeGreaterThanOrEqual((fieldBox?.y ?? 0) + (fieldBox?.height ?? 0));
  });
});

test.describe('at 200% text, 1280 px wide', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the toolbar is no wider than the content column', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 200);

    const search = await page.getByRole('search').boundingBox();
    const main = page.locator('main');
    const right = await main.evaluate((element) => element.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(element).paddingRight));
    expect((search?.x ?? 0) + (search?.width ?? 0)).toBeLessThanOrEqual(right);
    await expectNoSidewaysScroll(page);
  });
});

// A long tag filter at 200% text: the tag chip wraps before it squeezes the search field
// or widens the page (add-studio-date-column re-review, Important 1).
const longTag = 'machine-learning-and-ukrainian-food';

async function placeholderWidth(page: Page) {
  return page.getByRole('searchbox', { name: 'Search posts' }).evaluate((input) => {
    const context = document.createElement('canvas').getContext('2d');
    if (context === null) return Number.POSITIVE_INFINITY;
    context.font = getComputedStyle(input).font;
    return context.measureText((input as HTMLInputElement).placeholder).width;
  });
}

for (const width of [1024, 1280]) {
  test.describe(`at 200% text, ${String(width)} px wide, with a long tag`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('the search keeps room for its placeholder, and nothing scrolls sideways', async ({ page }) => {
      await page.goto(`/?tag=${longTag}`);
      await setTextSize(page, 200);

      const field = await page.getByRole('searchbox', { name: 'Search posts' }).boundingBox();
      expect(field?.width ?? 0).toBeGreaterThanOrEqual(await placeholderWidth(page));
      await expectNoSidewaysScroll(page);
      const chip = await page.getByRole('group', { name: 'Tag filter' }).boundingBox();
      const content = await page.locator('main').evaluate((main) => {
        const rect = main.getBoundingClientRect();
        return rect.right - Number.parseFloat(getComputedStyle(main).paddingRight);
      });
      expect((chip?.x ?? 0) + (chip?.width ?? 0)).toBeLessThanOrEqual(content + 0.5);
    });
  });
}
