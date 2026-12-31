import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './test.ts';

// The toolbar's search field, tag chip and sort button, and a phone row's status and date,
// line up (add-studio-date-column, "The laptop toolbar lines up" and "The phone toolbar and rows line up").

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  if (b === null) throw new Error('not rendered');
  return { left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height };
}

/** The visible search field (the label around the input draws it). */
function searchField(page: Page) {
  return page.locator('main form[role="search"] label');
}

function toolbar(page: Page) {
  return page.locator('main div:has(> div > form[role="search"])');
}

function tagChip(page: Page) {
  return page.getByRole('group', { name: 'Tag filter' });
}

for (const width of [1024, 1280]) {
  test.describe(`${String(width)} px wide`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('without a tag, the search field fills the toolbar row, at least 44 rem', async ({ page }) => {
      await page.goto('/');
      const field = await box(searchField(page));
      const row = await box(toolbar(page));

      expect(field.right - field.left).toBeGreaterThanOrEqual(704);
      expect(Math.abs(row.right - field.right)).toBeLessThanOrEqual(1);
    });

    test('with a tag, the search field runs up to the tag chip at the row’s end', async ({ page }) => {
      await page.goto('/?tag=recent');
      const field = await box(searchField(page));
      const chip = await box(tagChip(page));
      const row = await box(toolbar(page));

      expect(chip.left - field.right).toBeGreaterThanOrEqual(0);
      expect(chip.left - field.right).toBeLessThanOrEqual(16);
      expect(Math.abs(row.right - chip.right)).toBeLessThanOrEqual(1);
    });
  });
}

// 35 characters: wider than the room a 44 rem field would leave (code review, Important 3).
const longTag = 'machine-learning-and-ukrainian-food';

for (const width of [1024, 1280]) {
  test.describe(`${String(width)} px wide with a long tag`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('the chip stays on the search row, at most 16 rem, its slug cut and whole on hover', async ({ page }) => {
      await page.goto(`/?tag=${longTag}`);
      const field = await box(searchField(page));
      const chip = await box(tagChip(page));
      const row = await box(toolbar(page));

      expect(Math.abs(chip.top - field.top)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(row.right - chip.right)).toBeLessThanOrEqual(1);
      expect(chip.right - chip.left).toBeLessThanOrEqual(256);
      const slug = tagChip(page).getByText(longTag, { exact: true });
      await expect(slug).toHaveAttribute('title', longTag);
      await expect(slug).toHaveCSS('text-overflow', 'ellipsis');
      expect(await slug.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    });
  });
}

test.describe('1280 px wide with a tag', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the tag chip has the search field’s top, bottom and text size', async ({ page }) => {
    await page.goto('/?tag=recent');
    const field = await box(searchField(page));
    const chip = await box(tagChip(page));

    expect(Math.abs(chip.top - field.top)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(chip.bottom - field.bottom)).toBeLessThanOrEqual(0.5);
    const inputSize = await page.getByRole('searchbox', { name: 'Search posts' }).evaluate((el) => getComputedStyle(el).fontSize);
    await expect(tagChip(page)).toHaveCSS('font-size', inputSize);
  });
});

test.describe('375 px wide', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('search and sort share a row, and the tag chip has a row of its own below them', async ({ page }) => {
    await page.goto('/?tag=recent');
    const field = await box(searchField(page));
    const sort = await box(page.getByRole('button', { name: /^Sort:/ }));
    const chip = await box(tagChip(page));

    expect(Math.abs(sort.top - field.top)).toBeLessThanOrEqual(0.5);
    expect(chip.top).toBeGreaterThanOrEqual(Math.max(field.bottom, sort.bottom));
    expect(Math.abs(chip.left - field.left)).toBeLessThanOrEqual(0.5);
  });

  test('a row’s status and date share one text baseline', async ({ page }) => {
    await page.goto('/?tag=recent');
    const row = page.getByRole('main').getByRole('list', { name: 'Posts' }).locator('> li').first();
    await expect(row).toContainText('Draft · Updated 2 hours ago');

    // Both texts are the same size and font, so equal text-box bottoms mean one baseline.
    const bottoms = await row.evaluate((li) => {
      const bottomOf = (node: Node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().bottom;
      };
      const status = [...li.querySelectorAll('span')].find((el) => el.textContent === 'Draft');
      const time = li.querySelector('time');
      const statusText = status && [...status.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
      const timeText = time?.firstChild;
      if (!statusText || !timeText) throw new Error('row text not found');
      return { status: bottomOf(statusText), date: bottomOf(timeText) };
    });

    expect(Math.abs(bottoms.status - bottoms.date)).toBeLessThanOrEqual(0.5);
  });
});
