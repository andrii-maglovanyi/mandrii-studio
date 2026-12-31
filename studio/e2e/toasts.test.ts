import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { test } from './test.ts';
import { fakeApi } from '../playwright.config.ts';
import { posts } from './fixtures.ts';
import { dismissButton, failureAnnouncement, failureToast, menuButton, successToast, toastRegion } from './toast-locators.ts';

// Row action results as toasts (polish-studio-list design.md §1). The actions API starts
// as Plans (draft), Hello (published) and the untitled draft from 27 December 2026.
test.use({ server: 'actions', viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

async function choose(page: Page, name: string, item: 'Publish' | 'Unpublish') {
  await menuButton(page, name).click();
  await page.getByRole('menuitem', { name: item }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: item }).click();
}

async function publish(page: Page, name: string) {
  await choose(page, name, 'Publish');
}

/**
 * Publishes Plans and stops the page clock (after `clock.install()`): from then on only
 * runFor moves it. Returns how long the toast's timer has run, by the page's clock: the
 * time of the toast's first appearance in the DOM is recorded as it happens, and Base UI
 * starts the timer just before (design.md §7). The clock stops a safe 1 s ahead of its
 * reading, as a stop in the past fails.
 */
async function publishThenStopClock(page: Page): Promise<number> {
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-slot="toast"]') === null) return;
      document.documentElement.dataset.toastAt = String(Date.now());
      observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await publish(page, 'Plans');
  await expect(successToast(page, 'Published "Plans".')).toBeVisible();
  // The confirmation's backdrop fades out over the page, toasts included; stopped mid-fade
  // it would stay and take the pointer.
  await expect(page.locator('[data-slot="alert-dialog-overlay"]')).toHaveCount(0);
  const stopAt = (await page.evaluate(() => Date.now())) + 1000;
  await page.clock.pauseAt(stopAt);
  const shownAt = await page.evaluate(() => Number(document.documentElement.dataset.toastAt));
  return stopAt - shownAt;
}

/**
 * Plans' success toast while it is open. A closed toast is marked as ending and leaves on a
 * later frame, which a stopped page clock never reaches: it would still look visible, so
 * every check on a stopped clock uses this.
 */
function openPlansToast(page: Page) {
  return successToast(page, 'Published "Plans".').and(page.locator(':not([data-ending-style])'));
}

const failures = {
  plans: `Couldn't publish "Plans". Try again.`,
  hello: `Couldn't unpublish "Hello". Try again.`,
  untitled: "Couldn't publish the post from 27 December 2026. Try again.",
  zebra: `Couldn't unpublish "Zebra". Try again.`,
};

/** Four failed actions, oldest first: Plans, Hello, the untitled draft, Zebra. */
async function failFour(page: Page, request: APIRequestContext) {
  await request.post(`${fakeApi}/actions/__add-zebra`);
  for (const post of [posts.plans, posts.hello, posts.untitledDraft, posts.zebra]) {
    await request.post(`${fakeApi}/actions/__fail?id=${post.id}&mode=500`);
  }
  await page.goto('/');
  await choose(page, 'Plans', 'Publish');
  await expect(failureToast(page, failures.plans)).toBeVisible();
  await choose(page, 'Hello', 'Unpublish');
  await expect(failureToast(page, failures.hello)).toBeVisible();
  await choose(page, 'the post from 27 December 2026', 'Publish');
  await expect(failureToast(page, failures.untitled)).toBeVisible();
  await choose(page, 'Zebra', 'Unpublish');
  await expect(failureToast(page, failures.zebra)).toBeVisible();
}

test('a success shows as a polite toast and leaves focus where the action put it', async ({ page }) => {
  await page.goto('/');

  await publish(page, 'Plans');

  await expect(successToast(page, 'Published "Plans".')).toBeVisible();
  await expect(toastRegion(page)).toHaveAttribute('aria-live', 'polite');
  // Not in Base UI's urgent alert region, which only failures go to.
  await expect(failureAnnouncement(page, 'Published "Plans".')).toHaveCount(0);
  await expect(menuButton(page, 'Plans')).toBeFocused();
});

test('a success on Drafts goes after five seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?status=draft');

  const ran = await publishThenStopClock(page);

  await page.clock.runFor(4900 - ran);
  await expect(openPlansToast(page)).toBeVisible();
  await page.clock.runFor(100);
  await expect(openPlansToast(page)).toHaveCount(0);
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

test('a failure is announced urgently, stays until dismissed, and leaves focus on the row', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500`);
  await page.clock.install();
  await page.goto('/');

  await choose(page, 'Hello', 'Unpublish');
  const toast = failureToast(page, failures.hello);
  await expect(toast).toBeVisible();
  await expect(failureAnnouncement(page, failures.hello)).toHaveCount(1);
  await expect(menuButton(page, 'Hello')).toBeFocused();
  await page.clock.runFor(10_000);
  await expect(toast).toBeVisible();

  await toast.hover();
  await dismissButton(toast).click();
  await expect(toast).toHaveCount(0);
});

test('a later result for the same post replaces its failure', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
  await page.goto('/');
  await publish(page, 'Plans');
  await expect(failureToast(page, failures.plans)).toBeVisible();

  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=none`);
  await publish(page, 'Plans');

  await expect(successToast(page, 'Published "Plans".')).toBeVisible();
  await expect(failureToast(page, failures.plans)).toHaveCount(0);
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(1);
});

test('three toasts show at once; the oldest waits hidden and inert until one goes', async ({ page, request }) => {
  await failFour(page, request);

  const oldest = failureToast(page, failures.plans);
  await expect(oldest).toHaveAttribute('data-limited');
  await expect(oldest).toBeHidden();
  await expect(oldest).toHaveAttribute('inert');
  for (const text of [failures.hello, failures.untitled, failures.zebra]) await expect(failureToast(page, text)).toBeVisible();

  const newest = failureToast(page, failures.zebra);
  await newest.hover();
  await dismissButton(newest).click();
  await expect(oldest).toBeVisible();
  await expect(oldest).not.toHaveAttribute('inert');
});

test('a result that replaces a hidden failure shows as the newest toast, at the bottom', async ({ page, request }) => {
  await failFour(page, request);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=none`);

  await publish(page, 'Plans');

  const success = successToast(page, 'Published "Plans".');
  await expect(success).toBeVisible();
  await expect(failureToast(page, failures.plans)).toHaveCount(0);
  const bottoms = await Promise.all(
    [failures.untitled, failures.zebra].map(async (text) => {
      const box = await failureToast(page, text).boundingBox();
      return (box?.y ?? 0) + (box?.height ?? 0);
    }),
  );
  const box = await success.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(Math.max(...bottoms));
});

/** Moves the pointer onto the success toast, by position: whatever is there gets the hover. */
async function pointAtToast(page: Page) {
  const box = await successToast(page, 'Published "Plans".').boundingBox();
  await page.mouse.move((box?.x ?? 0) + 20, (box?.y ?? 0) + 10);
}

for (const [how, enter, leave] of [
  ['hovered', pointAtToast, (page: Page) => page.mouse.move(10, 10)],
  ['focused', (page: Page) => page.keyboard.press('F6'), (page: Page) => page.keyboard.press('F6')],
] as const) {
  test(`a success pauses while ${how} and then gets the rest of its five seconds`, async ({ page }) => {
    await page.clock.install();
    await page.goto('/');
    const ran = await publishThenStopClock(page);
    // Halfway: a timer that restarted from five seconds would then outlive one that resumed.
    await page.clock.runFor(2500 - ran);

    await enter(page);
    await page.clock.runFor(10_000);
    await expect(openPlansToast(page)).toBeVisible();
    await leave(page);
    await page.clock.runFor(2400);
    await expect(openPlansToast(page)).toBeVisible();
    await page.clock.runFor(100);
    await expect(openPlansToast(page)).toHaveCount(0);
  });
}

test('“no longer exists” has a neutral icon, not the success tick', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=404`);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');

  await publish(page, 'Plans');

  const toast = successToast(page, '"Plans" no longer exists.');
  await expect(toast).toBeVisible();
  // The muted text colour (#5d6b7f), where a success has the published green.
  await expect(toast.locator('svg').first()).toHaveCSS('color', 'rgb(93, 107, 127)');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  async function publishInSheet(page: Page, name: string) {
    await menuButton(page, name).click();
    await page.getByRole('dialog', { name }).getByRole('button', { name: 'Publish' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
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
    const dismiss = dismissButton(toast);

    const box = await dismiss.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await dismiss.click();
    await expect(toast).toHaveCount(0);
  });
});
