import { expect, test, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { posts } from './fixtures.ts';
import { dismissButton, failureToast, menuButton, successToast } from './toast-locators.ts';

// Signed out in the list (add-owner-login specs/studio-site "Row action feedback", specs/studio-sign-in
// "An action after the session ended keeps the work", mockups/toast-laptop-light.png): a row action the
// API refuses puts the row back and shows one toast that offers to sign in, not the row's own failure.
// The actions API starts as Plans (draft), Hello (published) and the untitled draft.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const signedOut = "You're signed out. Sign in, then try again.";
const rows = (page: Page) => page.getByRole('main').getByRole('table').locator('tbody tr');
const row = (page: Page, name: string) => rows(page).filter({ has: page.getByRole('link', { name, exact: true }) });

async function choose(page: Page, name: string, item: 'Publish' | 'Unpublish' | 'Delete') {
  await menuButton(page, name).click();
  await page.getByRole('menuitem', { name: item }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: item }).click();
}

/**
 * Counts the alert regions that have said the signed-out sentence. Base UI announces an urgent
 * toast through an alert region of its own, one per toast, so a toast added again is a new one.
 */
async function countAnnouncements(page: Page) {
  await page.evaluate((text) => {
    const root = document.documentElement;
    root.dataset.announced = '0';
    const seen = new WeakSet<Element>();
    new MutationObserver(() => {
      for (const alert of document.querySelectorAll('[role="alert"]')) {
        if (seen.has(alert) || !alert.textContent.includes(text)) continue;
        seen.add(alert);
        root.dataset.announced = String(Number(root.dataset.announced) + 1);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  }, signedOut);
}
const announced = (page: Page) => page.evaluate(() => Number(document.documentElement.dataset.announced));

for (const [action, name, back] of [
  ['Publish', 'Plans', 'Draft'],
  ['Unpublish', 'Hello', 'Published'],
  ['Delete', 'Hello', 'Published'],
] as const) {
  test(`${action} after the session ended puts ${name} back and shows the signed-out toast`, async ({ page, request }) => {
    await page.goto('/');
    await request.post(`${fakeApi}/actions/__end-session`);

    await choose(page, name, action);

    await expect(failureToast(page, signedOut)).toBeVisible();
    await expect(row(page, name)).toContainText(back);
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(1);
    await expect(page.locator('[data-slot="toast"]')).not.toContainText(name);
  });
}

test('three refused actions show one toast, the newest, announced each time', async ({ page, request }) => {
  await page.goto('/');
  await countAnnouncements(page);
  await request.post(`${fakeApi}/actions/__end-session`);

  await choose(page, 'Plans', 'Publish');
  await expect(failureToast(page, signedOut)).toBeVisible();
  await choose(page, 'Hello', 'Unpublish');
  await expect.poll(() => announced(page)).toBe(2);
  await choose(page, 'Hello', 'Delete');

  await expect.poll(() => announced(page)).toBe(3);
  await expect(page.locator('[data-slot="toast"]:not([data-ending-style])')).toHaveCount(1);
  await expect(failureToast(page, signedOut)).toHaveCount(1);
});

test('the toast is still shown after ten seconds, and Dismiss removes it', async ({ page, request }) => {
  await page.clock.install();
  await page.goto('/');
  await request.post(`${fakeApi}/actions/__end-session`);

  await choose(page, 'Plans', 'Publish');
  const toast = failureToast(page, signedOut);
  await expect(toast).toBeVisible();
  await page.clock.runFor(10_000);
  await expect(toast).toBeVisible();

  await toast.hover();
  await dismissButton(toast).click();
  await expect(toast).toHaveCount(0);
});

// Second code review (2027-01-01): the signed-out toast replaces the row's own failure (design.md §11).
test('a row’s earlier failure goes when its next action is refused as signed out', async ({ page, request }) => {
  await page.goto('/');
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500&once=1`);
  await choose(page, 'Plans', 'Publish');
  await expect(failureToast(page, 'Couldn\'t publish "Plans". Try again.')).toBeVisible();

  await request.post(`${fakeApi}/actions/__end-session`);
  await choose(page, 'Plans', 'Publish');

  await expect(failureToast(page, signedOut)).toBeVisible();
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(1);
});

test('signed in again, a publish closes the toast and says so', async ({ page, request }) => {
  await page.goto('/');
  await request.post(`${fakeApi}/actions/__end-session`);
  await choose(page, 'Plans', 'Publish');
  await expect(failureToast(page, signedOut)).toBeVisible();

  await request.post(`${fakeApi}/actions/__reset`);
  await choose(page, 'Plans', 'Publish');

  await expect(successToast(page, 'Published "Plans".')).toBeVisible();
  await expect(failureToast(page, signedOut)).toHaveCount(0);
});

for (const percent of [100, 200]) {
  test.describe(`on a phone at ${String(percent)}% text`, () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test('the toast’s link and Dismiss are at least 44 by 44, and its text wraps', async ({ page, request }) => {
      await page.goto('/');
      await page.addStyleTag({ content: `html { font-size: ${String(percent)}% !important; }` });
      await request.post(`${fakeApi}/actions/__end-session`);

      await menuButton(page, 'Plans').click();
      await page.getByRole('dialog', { name: 'Plans' }).getByRole('button', { name: 'Publish' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();

      const toast = failureToast(page, signedOut);
      await expect(toast).toBeVisible();
      await toast.hover();
      for (const target of [toast.locator('a'), dismissButton(toast)]) {
        const box = await target.boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      const { scroll, client } = await toast.evaluate((element) => ({ scroll: element.scrollWidth, client: element.clientWidth }));
      expect(scroll).toBeLessThanOrEqual(client);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    });
  });
}
