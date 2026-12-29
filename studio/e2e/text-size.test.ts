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

test.describe('at 125% text, the table needs 47.5 rem (950 px) of list width', () => {
  test.use({ viewport: { width: 1164, height: 800 } });

  test('1 px short of it the list is compact rows with the sort button', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 125);

    await sizeContentTo(page, 949);

    await expect(table(page)).toBeHidden();
    await expect(compactRows(page)).toBeVisible();
    await expect(sortButton(page)).toBeVisible();
  });

  test('at exactly that width it is the table, with a Title column of at least 16 rem', async ({ page }) => {
    await page.goto('/');
    await setTextSize(page, 125);

    await sizeContentTo(page, 950);

    await expect(table(page)).toBeVisible();
    await expect(compactRows(page)).toBeHidden();
    await expect(sortButton(page)).toBeHidden();
    const title = await table(page).getByRole('columnheader', { name: /^Title/ }).boundingBox();
    expect(title?.width ?? 0).toBeGreaterThanOrEqual(320);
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
