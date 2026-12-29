import { expect, test, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { menuButton, successToast, toastRegion } from './toast-locators.ts';

// Row action results as toasts (polish-studio-list design.md §1). The actions API starts
// as Plans (draft), Hello (published) and the untitled draft from 27 December 2026.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

async function publish(page: Page, name: string) {
  await menuButton(page, name).click();
  await page.getByRole('menuitem', { name: 'Publish' }).click();
}

test('a success shows as a polite toast and leaves focus where the action put it', async ({ page }) => {
  await page.goto('/');

  await publish(page, 'Plans');

  await expect(successToast(page, 'Published "Plans".')).toBeVisible();
  await expect(toastRegion(page)).toHaveAttribute('aria-live', 'polite');
  await expect(menuButton(page, 'Plans')).toBeFocused();
});

test('a success on Drafts goes after five seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?status=draft');

  await publish(page, 'Plans');
  await expect(successToast(page, 'Published "Plans".')).toBeVisible();
  // Stop the clock's own flow: from here only runFor moves it. The toast's timer started a
  // moment before, so the checks leave it 200 ms either side of five seconds.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1);

  await page.clock.runFor(4800);
  await expect(successToast(page, 'Published "Plans".')).toBeVisible();
  await page.clock.runFor(200);
  await expect(successToast(page, 'Published "Plans".')).toHaveCount(0);
});

test('the list doesn’t move when a toast appears or goes', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  const header = page.locator('main thead');
  const before = await header.boundingBox();

  await publish(page, 'Plans');
  await expect(successToast(page, 'Published "Plans".')).toBeVisible();
  expect(await header.boundingBox()).toEqual(before);
  await page.clock.runFor(6000);
  await expect(successToast(page, 'Published "Plans".')).toHaveCount(0);
  expect(await header.boundingBox()).toEqual(before);
});

test('on a laptop the toast sits 24 px from the right and bottom edges', async ({ page }) => {
  await page.goto('/');

  await publish(page, 'Plans');

  const box = await successToast(page, 'Published "Plans".').boundingBox();
  expect(box).not.toBeNull();
  expect(1280 - ((box?.x ?? 0) + (box?.width ?? 0))).toBe(24);
  expect(800 - ((box?.y ?? 0) + (box?.height ?? 0))).toBe(24);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  async function publishInSheet(page: Page, name: string) {
    await menuButton(page, name).click();
    await page.getByRole('dialog', { name }).getByRole('button', { name: 'Publish' }).click();
  }

  test('the toast spans the width less 16 px a side, 16 px above the bottom', async ({ page }) => {
    await page.goto('/');

    await publishInSheet(page, 'Plans');

    const box = await successToast(page, 'Published "Plans".').boundingBox();
    expect(box?.x).toBe(16);
    expect(box?.width).toBe(375 - 32);
    expect(812 - ((box?.y ?? 0) + (box?.height ?? 0))).toBe(16);
  });

  test('the toast stays clear of the bottom safe area', async ({ page }) => {
    await page.goto('/');
    // Headless Chromium has no safe area; this stands in for a 34 px home indicator.
    await page.addStyleTag({ content: ':root { --toast-safe-bottom: 34px; }' });

    await publishInSheet(page, 'Plans');

    const box = await successToast(page, 'Published "Plans".').boundingBox();
    expect(812 - ((box?.y ?? 0) + (box?.height ?? 0))).toBe(50);
  });

  test('the toast’s Dismiss button has a 44 by 44 px area and removes it', async ({ page }) => {
    await page.goto('/');
    await publishInSheet(page, 'Plans');
    const toast = successToast(page, 'Published "Plans".');
    // The close button is announced once the toasts are hovered or focused (Base UI).
    await toast.hover();
    const dismiss = toast.getByRole('button', { name: 'Dismiss' });

    const box = await dismiss.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await dismiss.click();
    await expect(toast).toHaveCount(0);
  });
});
