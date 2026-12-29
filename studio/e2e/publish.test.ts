import { expect, test, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { posts, secretDetail } from './fixtures.ts';
import { actionRequestsSince, recordedRequests } from './requests.ts';

// Publish and unpublish from the list (upgrade-studio-post-list design.md §6): the row
// changes at once, is busy until the API answers, and the result is shown and
// announced. The actions API starts as Plans (draft), Hello (published) and the
// untitled draft from 27 December 2026.
test.use({ baseURL: servers.actions });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const plans = `/studio/posts/${posts.plans.id}`;

function row(page: Page, title: string) {
  return page.locator('main tbody tr').filter({ hasText: title });
}

function menuButton(page: Page, name: string) {
  return page.getByRole('button', { name: `Actions for ${name}` }).filter({ visible: true });
}

async function choose(page: Page, name: string, item: string) {
  await menuButton(page, name).click();
  await page.getByRole('menuitem', { name: item }).click();
}

function message(page: Page) {
  // A polite live region that is always there, so a message in it is announced.
  return page.getByRole('main').getByRole('status');
}

test('publishing a draft shows Published at once, then reads the list and counts again and says so', async ({
  page,
  request,
}) => {
  await request.post(`${fakeApi}/actions/__delay?ms=1500`);
  await page.goto('/');
  const before = (await recordedRequests(request)).length;

  await choose(page, 'Plans', 'Publish');

  await expect(row(page, 'Plans')).toContainText('Published');
  expect(await actionRequestsSince(request, before)).not.toContain('GET /studio/posts');
  await expect(message(page)).toHaveText('Published "Plans".');
  await expect(message(page)).toBeVisible();
  expect(await actionRequestsSince(request, before)).toEqual([
    `PUT ${plans}/publication`,
    'GET /studio/posts',
    'GET /studio/posts/counts',
  ]);
});

test('a busy row has its menu disabled while other rows stay usable', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__delay?ms=2000`);
  await page.goto('/');

  await choose(page, 'Plans', 'Publish');

  await expect(row(page, 'Plans')).toHaveAttribute('aria-busy', 'true');
  await expect(menuButton(page, 'Plans')).toBeDisabled();
  await menuButton(page, 'Hello').click();
  await expect(page.getByRole('menuitem', { name: 'Unpublish' })).toBeVisible();
});

test('a failed publish puts the row back, names the post and keeps focus on its menu', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
  await page.goto('/');

  await choose(page, 'Plans', 'Publish');

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(`Couldn't publish "Plans". Try again.`);
  await expect(row(page, 'Plans')).toContainText('Draft');
  await expect(menuButton(page, 'Plans')).toBeFocused();
  await expect(page.getByRole('main')).not.toContainText(secretDetail);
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
  await request.post(`${fakeApi}/actions/__delay?ms=1000`);
  await page.goto('/');

  await choose(page, 'Hello', 'Unpublish');

  await expect(row(page, 'Hello')).toContainText('Draft');
  await expect(message(page)).toHaveText('Unpublished "Hello".');
});

test('a failed unpublish puts Published back', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500`);
  await page.goto('/');

  await choose(page, 'Hello', 'Unpublish');

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(`Couldn't unpublish "Hello". Try again.`);
  await expect(row(page, 'Hello')).toContainText('Published');
});

test('an untitled post is named by its date in the error', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.untitledDraft.id}&mode=500`);
  await page.goto('/');

  await choose(page, 'the post from 27 December 2026', 'Publish');

  await expect(page.getByRole('main').getByRole('alert')).toHaveText("Couldn't publish the post from 27 December 2026. Try again.");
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

  await page.getByRole('button', { name: 'Dismiss' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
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

  async function chooseInSheet(page: Page, name: string, title: string, action: string) {
    await menuButton(page, name).click();
    await page.getByRole('dialog', { name: title }).getByRole('button', { name: action }).click();
  }

  test('a failed publish puts the row back, shows the error and returns focus to the sheet’s button', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
    await page.goto('/');

    await chooseInSheet(page, 'Plans', 'Plans', 'Publish');

    await expect(page.getByRole('main').getByRole('alert')).toHaveText(`Couldn't publish "Plans". Try again.`);
    await expect(page.getByRole('list', { name: 'Posts' })).toContainText('Plans');
    await expect(menuButton(page, 'Plans')).toBeFocused();
  });

  test('while it waits, the row’s sheet button is disabled', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__delay?ms=2000`);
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

  test('the error’s Dismiss button has a 44 by 44 px area', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
    await page.goto('/');
    await chooseInSheet(page, 'Plans', 'Plans', 'Publish');

    const box = await page.getByRole('button', { name: 'Dismiss' }).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
