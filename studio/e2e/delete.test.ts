import { expect, type Page } from '@playwright/test';
import { test } from './test.ts';
import { fakeApi } from '../playwright.config.ts';
import { posts, secretDetail } from './fixtures.ts';
import { actionRequestsSince, recordedRequests } from './requests.ts';
import { failureToast, successToast } from './toast-locators.ts';

// Delete from the list after a confirmation (upgrade-studio-post-list design.md §6).
// The actions API starts as Plans (draft), Hello (published) and the untitled draft.
test.use({ server: 'actions' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
// A test that holds the API's answers and fails before releasing them leaves nothing waiting.
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
});

function row(page: Page, title: string) {
  return page.locator('main tbody tr').filter({ hasText: title });
}

function menuButton(page: Page, name: string) {
  return page.getByRole('button', { name: `Actions for ${name}` }).filter({ visible: true });
}

async function askToDelete(page: Page, name: string) {
  await menuButton(page, name).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  return page.getByRole('alertdialog');
}

test('the dialog names the post, says it can’t be undone, and starts on Cancel', async ({ page }) => {
  await page.goto('/');

  const dialog = await askToDelete(page, 'Hello');

  await expect(dialog.getByRole('heading')).toHaveText('Delete "Hello"?');
  await expect(dialog).toContainText("This can't be undone.");
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
});

test('an untitled post’s dialog names it by its date', async ({ page }) => {
  await page.goto('/');

  const dialog = await askToDelete(page, 'the post from 27 December 2026');

  await expect(dialog.getByRole('heading')).toHaveText('Delete the post from 27 December 2026?');
});

test('confirming removes the row at once, deletes it, reads the list again and says so', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');
  const before = (await recordedRequests(request)).length;

  const dialog = await askToDelete(page, 'Hello');
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(row(page, 'Hello')).toHaveCount(0);
  expect(await actionRequestsSince(request, before)).not.toContain('GET /studio/posts');
  await request.post(`${fakeApi}/actions/__release`);
  await expect(successToast(page, 'Deleted "Hello".')).toBeVisible();
  expect(await actionRequestsSince(request, before)).toEqual([
    `DELETE /studio/posts/${posts.hello.id}`,
    'GET /studio/posts',
    'GET /studio/posts/counts',
  ]);
});

for (const how of ['Cancel', 'Escape']) {
  test(`${how} closes the dialog, keeps the row and returns focus to its menu`, async ({ page, request }) => {
    await page.goto('/');
    const before = (await recordedRequests(request)).length;

    const dialog = await askToDelete(page, 'Hello');
    if (how === 'Cancel') await dialog.getByRole('button', { name: 'Cancel' }).click();
    else await page.keyboard.press('Escape');

    await expect(dialog).toHaveCount(0);
    await expect(row(page, 'Hello')).toHaveCount(1);
    await expect(menuButton(page, 'Hello')).toBeFocused();
    expect((await actionRequestsSince(request, before)).filter((line) => line.startsWith('DELETE'))).toEqual([]);
  });
}

test('after a delete, focus moves to the next row’s menu', async ({ page }) => {
  await page.goto('/');

  const dialog = await askToDelete(page, 'Plans');
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(row(page, 'Plans')).toHaveCount(0);
  await expect(menuButton(page, 'Hello')).toBeFocused();
});

test('a failed delete brings the row back with an error and focus on its menu', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500`);
  await page.goto('/');

  const dialog = await askToDelete(page, 'Hello');
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(failureToast(page, `Couldn't delete "Hello". Try again.`)).toBeVisible();
  await expect(row(page, 'Hello')).toHaveCount(1);
  await expect(menuButton(page, 'Hello')).toBeFocused();
});

test('a delete the API never answers fails after the timeout and brings the row back', async ({ page, request }) => {
  test.setTimeout(30_000);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=hang`);
  await page.goto('/');

  const dialog = await askToDelete(page, 'Hello');
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(row(page, 'Hello')).toHaveCount(0);
  await expect(failureToast(page, `Couldn't delete "Hello". Try again.`)).toBeVisible({ timeout: 15_000 });
  await expect(row(page, 'Hello')).toHaveCount(1);
});

test('Back after a delete doesn’t show the deleted post', async ({ page }) => {
  await page.goto('/');
  const dialog = await askToDelete(page, 'Hello');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(successToast(page, 'Deleted "Hello".')).toBeVisible();

  await page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: /^Drafts/ }).click();
  await expect(page).toHaveURL(/status=draft/);
  await page.goBack();

  await expect(page).toHaveURL(/\/$/);
  await expect(row(page, 'Plans')).toHaveCount(1);
  await expect(row(page, 'Hello')).toHaveCount(0);
});

test('a failed delete shows nothing from the API’s error', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500`);
  await page.goto('/');

  const dialog = await askToDelete(page, 'Hello');
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(failureToast(page, `Couldn't delete "Hello". Try again.`)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(secretDetail);
});

test('after another row’s menu was opened and closed, a delete still moves focus to the next row', async ({ page }) => {
  await page.goto('/');
  await menuButton(page, 'the post from 27 December 2026').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  const dialog = await askToDelete(page, 'Plans');
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(successToast(page, 'Deleted "Plans".')).toBeVisible();
  // The dialog hands focus back when it has finished closing; nothing may move it then.
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(menuButton(page, 'Hello')).toBeFocused();
});

test('cancelling the dialog of a row that has gone meanwhile focuses the heading', async ({ page, request }) => {
  // Hello's unpublish is held, so its refresh arrives while Plans' dialog is open.
  await request.post(`${fakeApi}/actions/__hold`);
  await page.goto('/');
  await menuButton(page, 'Hello').click();
  await page.getByRole('menuitem', { name: 'Unpublish' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  const dialog = await askToDelete(page, 'Plans');
  // Plans is deleted elsewhere, at once, before Hello's answer comes back.
  await request.post(`${fakeApi}/actions/__delete?id=${posts.plans.id}`);
  await request.post(`${fakeApi}/actions/__release`);

  await expect(page.locator('main tbody [aria-busy="true"]')).toHaveCount(0);
  await expect(row(page, 'Plans')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Posts' })).toBeFocused();
});

test('deleting the last row moves focus to the new last row', async ({ page }) => {
  await page.goto('/');

  const dialog = await askToDelete(page, 'the post from 27 December 2026');
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(page.locator('main tbody tr')).toHaveCount(2);
  await expect(menuButton(page, 'Hello')).toBeFocused();
});

test('deleting the only row of a filter keeps the message and focuses the heading', async ({ page }) => {
  await page.goto('/?status=published');

  const dialog = await askToDelete(page, 'Hello');
  await dialog.getByRole('button', { name: 'Delete' }).click();

  await expect(page.getByText('No posts match these filters.')).toBeVisible();
  await expect(successToast(page, 'Deleted "Hello".')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Posts' })).toBeFocused();
});

test('the dialog keeps the post’s name while it closes', async ({ page }) => {
  await page.goto('/');
  const titles: string[] = [];
  await page.exposeFunction('recordTitle', (text: string) => titles.push(text));
  await page.evaluate(() => {
    new MutationObserver(() => {
      const heading = document.querySelector('[role="alertdialog"] h2');
      if (heading?.textContent) (window as unknown as { recordTitle: (t: string) => Promise<void> }).recordTitle(heading.textContent).catch(() => undefined);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

  const dialog = await askToDelete(page, 'Hello');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);

  expect(titles.filter((title) => title !== 'Delete "Hello"?')).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('deleting from the sheet announces it and moves focus to the next row', async ({ page }) => {
    await page.goto('/');

    await menuButton(page, 'Plans').click();
    await page.getByRole('dialog', { name: 'Plans' }).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

    await expect(successToast(page, 'Deleted "Plans".')).toBeVisible();
    await expect(menuButton(page, 'Hello')).toBeFocused();
  });

  test('the dialog’s Cancel and Delete have a 44 by 44 px area', async ({ page }) => {
    await page.goto('/');

    await menuButton(page, 'Plans').click();
    await page.getByRole('dialog', { name: 'Plans' }).getByRole('button', { name: 'Delete' }).click();
    const dialog = page.getByRole('alertdialog');
    // Measured once the opening zoom (from 95%) has finished.
    await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished)));

    for (const name of ['Cancel', 'Delete']) {
      const box = await dialog.getByRole('button', { name }).boundingBox();
      expect(box?.width ?? 0, name).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
  });

  test('deleting the only row of a filter from the sheet focuses the heading', async ({ page }) => {
    await page.goto('/?status=published');

    await menuButton(page, 'Hello').click();
    await page.getByRole('dialog', { name: 'Hello' }).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

    await expect(successToast(page, 'Deleted "Hello".')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Posts' })).toBeFocused();
  });
});
