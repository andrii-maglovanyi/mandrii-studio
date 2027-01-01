import { expect, test, type Locator, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { paintedRing } from './focus-ring.ts';
import { menuButton, successToast } from './toast-locators.ts';
import { openList } from './list-page.ts';

// Keyboard focus must be visible where it lands: the outline is checked in the rendered
// pixels, so a parent that clips it fails (polish-studio-list review, findings 1 and 2).
test.use({ colorScheme: 'light' });

async function expectRingOnAllSides(page: Page, target: Locator) {
  await expect(target).toBeFocused();
  const sides = await paintedRing(page, target);
  for (const [side, pixels] of Object.entries(sides)) expect(pixels, `${side} edge of the focus ring`).toBeGreaterThan(8);
}

/** Moves focus to `target` the way the keyboard would show it (:focus-visible). */
async function keyboardFocus(page: Page, target: Locator) {
  await page.keyboard.press('Tab');
  await target.focus();
}

test('the check sees an unclipped ring: the rail’s Posts link', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openList(page);
  const posts = page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Posts' });

  await keyboardFocus(page, posts);

  await expectRingOnAllSides(page, posts);
});

for (const width of [375, 1024]) {
  test(`at ${width} px each status tab shows its whole focus ring`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openList(page);
    const tabs = page.getByRole('main').getByRole('navigation', { name: 'Status' }).getByRole('link');
    await expect(tabs).toHaveCount(3);

    for (const tab of await tabs.all()) {
      await keyboardFocus(page, tab);
      await expectRingOnAllSides(page, tab);
    }
  });
}

for (const width of [375, 1024]) {
  test(`at ${width} px each status tab’s label and count keep clear of its inset ring`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openList(page);
    const tabs = page.getByRole('main').getByRole('navigation', { name: 'Status' }).getByRole('link');
    await expect(tabs).toHaveCount(3);

    for (const tab of await tabs.all()) {
      // The ring is 2 px wide inside the tab's edge: the text needs at least 3 px of room.
      const gaps = await tab.evaluate((link) => {
        const range = document.createRange();
        range.selectNodeContents(link);
        const text = range.getBoundingClientRect();
        const box = link.getBoundingClientRect();
        return { left: text.left - box.left, right: box.right - text.right };
      });
      expect(gaps.left, `${await tab.innerText()}: left`).toBeGreaterThanOrEqual(3);
      expect(gaps.right, `${await tab.innerText()}: right`).toBeGreaterThanOrEqual(3);
    }
  });
}

test.describe('the toasts', () => {
  test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
  test.beforeEach(async ({ request }) => {
    await request.post(`${fakeApi}/actions/__reset`);
  });

  test('F6 moves focus to the toasts and shows a ring around them', async ({ page }) => {
    await openList(page);
    await menuButton(page, 'Plans').click();
    await page.getByRole('menuitem', { name: 'Publish' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
    await expect(successToast(page, 'Published "Plans".')).toBeVisible();
    await expect(page.locator('[data-slot="alert-dialog-overlay"]')).toHaveCount(0);

    await page.keyboard.press('F6');

    await expectRingOnAllSides(page, page.locator('[data-slot="toast-viewport"]'));
  });
});
