import { expect, type Page } from '@playwright/test';
import { test } from './test.ts';
import { fakeApi } from '../playwright.config.ts';
import { posts, secretDetail } from './fixtures.ts';
import { actionRequestsSince, recordedRequests } from './requests.ts';
import { dismissButton, failureToast, toastRegion } from './toast-locators.ts';

// Publish and unpublish from the list (upgrade-studio-post-list design.md §6): the row
// changes at once, is busy until the API answers, and the result is shown and
// announced. The actions API starts as Plans (draft), Hello (published) and the
// untitled draft from 27 December 2026.
test.use({ server: 'actions' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
// A test that holds the API's answers and fails before releasing them leaves nothing waiting.
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
});

const plans = `/studio/posts/${posts.plans.id}`;

function row(page: Page, title: string) {
  return page.locator('main tbody tr').filter({ hasText: title });
}

function menuButton(page: Page, name: string) {
  return page.getByRole('button', { name: `Actions for ${name}` }).filter({ visible: true });
}

/** Chooses Publish or Unpublish in the row's menu: the confirmation dialog opens. */
async function ask(page: Page, name: string, item: 'Publish' | 'Unpublish') {
  await menuButton(page, name).click();
  await page.getByRole('menuitem', { name: item }).click();
  return page.getByRole('alertdialog');
}

/** Chooses Publish or Unpublish and confirms it. */
async function choose(page: Page, name: string, item: 'Publish' | 'Unpublish') {
  const dialog = await ask(page, name, item);
  await dialog.getByRole('button', { name: item }).click();
}

test.describe('the confirmation (polish-studio-list design.md §2)', () => {
  test('Publish names the post, says it will appear on the site, starts on Cancel and changes nothing yet', async ({ page, request }) => {
    await page.goto('/');
    const before = (await recordedRequests(request)).length;

    const dialog = await ask(page, 'Plans', 'Publish');

    await expect(dialog.getByRole('heading')).toHaveText('Publish "Plans"?');
    await expect(dialog).toContainText('It will appear on the public site.');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Publish' })).toBeVisible();
    await expect(row(page, 'Plans')).toContainText('Draft');
    expect(await actionRequestsSince(request, before)).toEqual([]);
  });

  test('Unpublish says the post will leave the site and starts on Cancel', async ({ page }) => {
    await page.goto('/');

    const dialog = await ask(page, 'Hello', 'Unpublish');

    await expect(dialog.getByRole('heading')).toHaveText('Unpublish "Hello"?');
    await expect(dialog).toContainText('It will leave the public site. You can publish it again later.');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Unpublish' })).toBeVisible();
  });

  test('an untitled post’s dialog names it by its date', async ({ page }) => {
    await page.goto('/');

    const dialog = await ask(page, 'the post from 27 December 2026', 'Publish');

    await expect(dialog.getByRole('heading')).toHaveText('Publish the post from 27 December 2026?');
  });

  for (const how of ['Cancel', 'Escape', 'Enter straight away'] as const) {
    test(`${how} closes the dialog, returns focus to the menu and sends nothing`, async ({ page, request }) => {
      await page.goto('/');
      const before = (await recordedRequests(request)).length;
      const dialog = await ask(page, 'Hello', 'Unpublish');
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();

      if (how === 'Cancel') await dialog.getByRole('button', { name: 'Cancel' }).click();
      else await page.keyboard.press(how === 'Escape' ? 'Escape' : 'Enter');

      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(menuButton(page, 'Hello')).toBeFocused();
      await expect(row(page, 'Hello')).toContainText('Published');
      expect(await actionRequestsSince(request, before)).toEqual([]);
    });
  }
});

/** The toasts' polite region: a success or "no longer exists" shows in it. */
function message(page: Page) {
  return toastRegion(page);
}

test('publishing a draft shows Published at once, then reads the list and counts again and says so', async ({
  page,
  request,
}) => {
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');
  const before = (await recordedRequests(request)).length;

  await choose(page, 'Plans', 'Publish');

  await expect(row(page, 'Plans')).toContainText('Published');
  expect(await actionRequestsSince(request, before)).not.toContain('GET /studio/posts');
  await request.post(`${fakeApi}/actions/__release`);
  await expect(message(page)).toHaveText('Published "Plans".');
  await expect(message(page)).toBeVisible();
  expect(await actionRequestsSince(request, before)).toEqual([
    `PUT ${plans}/publication`,
    'GET /studio/posts',
    'GET /studio/posts/counts',
  ]);
});

// While the API waits, the row's date and an untitled post's name follow its new status,
// as "Each post shows one date" says (add-studio-date-column, review Important 1).
function dateCell(page: Page, title: string) {
  return row(page, title).locator('td').nth(2);
}

/** The row's date as it reads while the action still waits: read once, then checked still busy. */
async function dateWhileBusy(page: Page, title: string) {
  await expect(row(page, title)).toHaveAttribute('aria-busy', 'true');
  const text = await dateCell(page, title).textContent();
  await expect(row(page, title)).toHaveAttribute('aria-busy', 'true');
  return text;
}

test('while a publish waits, the row shows its publication, unlabelled', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');
  await expect(dateCell(page, 'Plans')).toHaveText(/^Updated /);

  await choose(page, 'Plans', 'Publish');

  expect(await dateWhileBusy(page, 'Plans')).toMatch(/^just now,/);
  await request.post(`${fakeApi}/actions/__release`);
  await expect(row(page, 'Plans')).toContainText('Published');
});

test('while an unpublish waits, the row shows its update, labelled', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');
  await expect(dateCell(page, 'Hello')).not.toHaveText(/^Updated /);

  await choose(page, 'Hello', 'Unpublish');

  expect(await dateWhileBusy(page, 'Hello')).toMatch(/^Updated just now,/);
  await request.post(`${fakeApi}/actions/__release`);
  await expect(row(page, 'Hello')).toContainText('Draft');
});

test('while publishing an untitled draft waits, it is named by today, its publication day', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');
  const today = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Europe/London' }).format(new Date());
  const untitled = page.locator('main tbody tr').filter({ hasText: '27 December 2026' });
  await menuButton(page, 'the post from 27 December 2026').click();
  await page.getByRole('menuitem', { name: 'Publish' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();

  const busy = page.locator('main tbody tr[aria-busy="true"]');
  await expect(busy).toHaveCount(1);
  const name = await busy.locator('td').first().textContent();
  const label = await busy.getByRole('button').first().getAttribute('aria-label');
  await expect(busy).toHaveCount(1);
  expect(name).toContain(`Untitled: ${today}`);
  expect(label).toBe(`Actions for the post from ${today}`);
  await expect(untitled).toHaveCount(0);
  await request.post(`${fakeApi}/actions/__release`);
});

test('a busy row has its menu disabled while other rows stay usable', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');

  await choose(page, 'Plans', 'Publish');

  await expect(row(page, 'Plans')).toHaveAttribute('aria-busy', 'true');
  await expect(menuButton(page, 'Plans')).toBeDisabled();
  await menuButton(page, 'Hello').click();
  await expect(page.getByRole('menuitem', { name: 'Unpublish' })).toBeVisible();
  // All of this while Plans still waits.
  await expect(row(page, 'Plans')).toHaveAttribute('aria-busy', 'true');
});

test('a failed publish puts the row back, names the post and keeps focus on its menu', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
  await page.goto('/');

  await choose(page, 'Plans', 'Publish');

  await expect(failureToast(page, `Couldn't publish "Plans". Try again.`)).toBeVisible();
  await expect(row(page, 'Plans')).toContainText('Draft');
  await expect(menuButton(page, 'Plans')).toBeFocused();
  await expect(page.locator('body')).not.toContainText(secretDetail);
});

test('publishing a post deleted elsewhere reads the list again and says it no longer exists', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=404`);
  await page.goto('/');

  await choose(page, 'Plans', 'Publish');

  await expect(message(page)).toHaveText('"Plans" no longer exists.');
  await expect(row(page, 'Plans')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Posts' })).toBeFocused();
});

test('unpublishing shows Draft at once and says so', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');

  await choose(page, 'Hello', 'Unpublish');

  await expect(row(page, 'Hello')).toContainText('Draft');
  await request.post(`${fakeApi}/actions/__release`);
  await expect(message(page)).toHaveText('Unpublished "Hello".');
});

test('a failed unpublish puts Published back', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500`);
  await page.goto('/');

  await choose(page, 'Hello', 'Unpublish');

  await expect(failureToast(page, `Couldn't unpublish "Hello". Try again.`)).toBeVisible();
  await expect(row(page, 'Hello')).toContainText('Published');
});

test('an untitled post is named by its date in the error', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.untitledDraft.id}&mode=500`);
  await page.goto('/');

  await choose(page, 'the post from 27 December 2026', 'Publish');

  await expect(failureToast(page, "Couldn't publish the post from 27 December 2026. Try again.")).toBeVisible();
});

test('a success on a filtered list stays visible for five seconds after the row leaves', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?status=draft');

  await choose(page, 'Plans', 'Publish');

  await expect(row(page, 'Plans')).toHaveCount(0);
  await expect(message(page)).toHaveText('Published "Plans".');
  await page.clock.runFor(4000);
  await expect(message(page)).toBeVisible();
  await page.clock.runFor(1500);
  await expect(message(page)).toHaveText('');
});

test('the error can be dismissed', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
  await page.goto('/');
  await choose(page, 'Plans', 'Publish');
  const toast = failureToast(page, `Couldn't publish "Plans". Try again.`);
  // Base UI shows the close button to assistive tech once the toasts are hovered or focused.
  await toast.hover();

  await dismissButton(toast).click();

  await expect(toast).toHaveCount(0);
});

for (const [outcome, mode] of [
  ['succeeds', undefined],
  ['finds its post gone', '404'],
] as const) {
  test(`a failure stays shown when another row’s action ${outcome} after it`, async ({ page, request }) => {
    // Plans waits while Hello's menu and dialog are used.
    await request.post(`${fakeApi}/actions/__hold`);
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
    if (mode !== undefined) await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=${mode}`);
    await page.goto('/');
    const before = (await recordedRequests(request)).length;

    // Hello's menu stays usable while Plans waits; its action runs after Plans' fails.
    await choose(page, 'Plans', 'Publish');
    await choose(page, 'Hello', 'Unpublish');
    await expect(page.locator('main tbody [aria-busy="true"]')).toHaveCount(2);
    // Plans' request is held; Hello's is sent only once Plans' has failed.
    await expect.poll(() => actionRequestsSince(request, before)).toEqual([`PUT ${plans}/publication`]);
    await request.post(`${fakeApi}/actions/__release`);
    await expect(page.locator('main tbody [aria-busy="true"]')).toHaveCount(0);

    await expect(failureToast(page, `Couldn't publish "Plans". Try again.`)).toBeVisible();
  });
}

// One attempt per test: a second would close a menu the first had opened.
for (const attempt of ['Enter', 'a click'] as const) {
  test(`while it waits, the row’s menu button keeps focus and ${attempt} does not open it`, async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__hold`);
    await page.goto('/');

    await choose(page, 'Plans', 'Publish');

    // Short timeouts: all of this happens while the action is held.
    await expect(menuButton(page, 'Plans')).toBeDisabled({ timeout: 1000 });
    await expect(menuButton(page, 'Plans')).toBeFocused({ timeout: 1000 });
    if (attempt === 'Enter') await page.keyboard.press('Enter');
    else await menuButton(page, 'Plans').click({ force: true });
    await expect(menuButton(page, 'Plans')).toBeDisabled({ timeout: 100 });
    await request.post(`${fakeApi}/actions/__release`);

    // A menu opened while waiting would still be open once the action has finished.
    await expect(page.locator('main tbody [aria-busy="true"]')).toHaveCount(0);
    await expect(page.getByRole('menu')).toHaveCount(0);
  });
}

test('the failure message stays in view while the page scrolls', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 150 });
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500`);
  await page.goto('/');
  await choose(page, 'Hello', 'Unpublish');
  const alert = failureToast(page, `Couldn't unpublish "Hello". Try again.`);
  await expect(alert).toBeVisible();

  await page.mouse.move(800, 100);
  await page.mouse.wheel(0, 2000);

  // The first row, which comes after the message, has scrolled above the window:
  // a message that didn't stick would be above it too.
  await expect.poll(async () => (await page.locator('main tbody tr').first().boundingBox())?.y ?? 0).toBeLessThan(0);
  const box = await alert.boundingBox();
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(150);
});

test('a result that arrives while another dialog is open leaves focus in that dialog', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');
  await choose(page, 'Plans', 'Publish');
  await expect(row(page, 'Plans')).toHaveAttribute('aria-busy', 'true');

  const dialog = await ask(page, 'Hello', 'Unpublish');
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  await expect(cancel).toBeFocused();
  // The result hasn't arrived yet: it comes only while this dialog is open.
  await expect(row(page, 'Plans')).toHaveAttribute('aria-busy', 'true');
  await request.post(`${fakeApi}/actions/__release`);
  await expect(page.locator('main tbody [aria-busy="true"]')).toHaveCount(0, { timeout: 6000 });
  await expect(page.getByRole('region', { name: 'Notifications' })).toContainText('Published "Plans".');

  await expect(dialog).toBeVisible();
  await expect(cancel).toBeFocused();
});

test.describe('when the action empties or changes the shown list', () => {
  test('unpublishing the only published post keeps the message and moves focus to the heading', async ({ page }) => {
    await page.goto('/?status=published');

    await choose(page, 'Hello', 'Unpublish');

    await expect(page.getByText('No posts match these filters.')).toBeVisible();
    await expect(message(page)).toHaveText('Unpublished "Hello".');
    await expect(page.getByRole('heading', { level: 1, name: 'Posts' })).toBeFocused();
  });

  test('publishing a post that stays in the list returns focus to its menu', async ({ page }) => {
    await page.goto('/');

    await choose(page, 'Plans', 'Publish');

    await expect(message(page)).toHaveText('Published "Plans".');
    await expect(menuButton(page, 'Plans')).toBeFocused();
  });

  test('publishing from Drafts, where the row leaves, moves focus to the heading', async ({ page }) => {
    await page.goto('/?status=draft');

    await choose(page, 'Plans', 'Publish');

    await expect(row(page, 'Plans')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Posts' })).toBeFocused();
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  async function chooseInSheet(page: Page, name: string, title: string, action: 'Publish' | 'Unpublish') {
    await menuButton(page, name).click();
    await page.getByRole('dialog', { name: title }).getByRole('button', { name: action }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: action }).click();
  }

  test('a failed publish puts the row back, shows the error and returns focus to the sheet’s button', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
    await page.goto('/');

    await chooseInSheet(page, 'Plans', 'Plans', 'Publish');

    await expect(failureToast(page, `Couldn't publish "Plans". Try again.`)).toBeVisible();
    await expect(page.getByRole('list', { name: 'Posts' })).toContainText('Plans');
    await expect(menuButton(page, 'Plans')).toBeFocused();
  });

  test('while it waits, the row’s sheet button is disabled', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__hold`);
    await page.goto('/');

    await chooseInSheet(page, 'Plans', 'Plans', 'Publish');

    await expect(menuButton(page, 'Plans')).toBeDisabled();
  });

  test('unpublishing the only published post keeps the message and focuses the heading', async ({ page }) => {
    await page.goto('/?status=published');

    await chooseInSheet(page, 'Hello', 'Hello', 'Unpublish');

    await expect(message(page)).toHaveText('Unpublished "Hello".');
    await expect(page.getByRole('heading', { level: 1, name: 'Posts' })).toBeFocused();
  });

  test('while it waits, the row’s sheet button keeps focus and does not open', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__hold`);
    await page.goto('/');

    await chooseInSheet(page, 'Plans', 'Plans', 'Publish');

    // Short timeouts: all of this happens while the action is held.
    await expect(menuButton(page, 'Plans')).toBeDisabled({ timeout: 1000 });
    await expect(menuButton(page, 'Plans')).toBeFocused({ timeout: 1000 });
    await menuButton(page, 'Plans').click({ force: true });
    await expect(menuButton(page, 'Plans')).toBeDisabled({ timeout: 100 });
    await request.post(`${fakeApi}/actions/__release`);

    // A sheet opened while waiting would still be open once the action has finished.
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Plans', exact: true })).toHaveCount(0);
  });

  async function askInSheet(page: Page, name: string, action: 'Publish' | 'Unpublish') {
    await menuButton(page, name).click();
    await page.getByRole('dialog', { name }).getByRole('button', { name: action }).click();
    return page.getByRole('alertdialog');
  }

  test('Publish asks first: Cancel is focused and nothing is sent yet', async ({ page, request }) => {
    await page.goto('/');
    const before = (await recordedRequests(request)).length;

    const dialog = await askInSheet(page, 'Plans', 'Publish');

    await expect(dialog.getByRole('heading')).toHaveText('Publish "Plans"?');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    // The page behind the dialog is inert, so out of the accessibility tree: found by CSS.
    await expect(page.locator('main li').filter({ hasText: 'Plans' })).toContainText('Draft');
    expect(await actionRequestsSince(request, before)).toEqual([]);
  });

  for (const how of ['Cancel', 'Escape'] as const) {
    test(`${how} closes the dialog and returns focus to the row’s button`, async ({ page, request }) => {
      await page.goto('/');
      const before = (await recordedRequests(request)).length;
      const dialog = await askInSheet(page, 'Hello', 'Unpublish');
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();

      if (how === 'Cancel') await dialog.getByRole('button', { name: 'Cancel' }).click();
      else await page.keyboard.press('Escape');

      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(menuButton(page, 'Hello')).toBeFocused();
      expect(await actionRequestsSince(request, before)).toEqual([]);
    });
  }

  test('the error’s Dismiss button has a 44 by 44 px area', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
    await page.goto('/');
    await chooseInSheet(page, 'Plans', 'Plans', 'Publish');
    const toast = failureToast(page, `Couldn't publish "Plans". Try again.`);
    await toast.hover();

    const box = await dismissButton(toast).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
