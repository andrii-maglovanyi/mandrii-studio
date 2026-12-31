import { expect } from '@playwright/test';
import { test } from './test.ts';
import { fakeApi, servers } from '../playwright.config.ts';
import { posts, secretDetail } from './fixtures.ts';
import { recordedRequests } from './requests.ts';

// The editor's pages (specs/studio-editor "Editor pages", add-studio-post-editor
// design.md §1). The actions API starts as Plans (draft, body "Ideas for 2027", tag Go),
// Hello (published) and the untitled draft from 27 December 2026.
test.use({ server: 'actions' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const unknownId = '00000000-0000-4000-8000-0000000000ff';

test('an existing post opens with its fields, h1 and document title', async ({ page }) => {
  const res = await page.goto(`/posts/${posts.plans.id}`);

  expect(res?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit post');
  await expect(page).toHaveTitle('Plans · Mandrii Studio');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Plans');
  await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue('Ideas for 2027');
  await expect(page.getByRole('textbox', { name: 'Slug' }).filter({ visible: true })).toHaveValue('plans');
  await expect(page.getByRole('list', { name: 'Tags' }).filter({ visible: true }).getByRole('listitem')).toHaveText(['Go']);
});

test('an untitled post is named by its date in the document title', async ({ page }) => {
  await page.goto(`/posts/${posts.untitledDraft.id}`);

  await expect(page).toHaveTitle('Post from 27 December 2026 · Mandrii Studio');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('');
});

test('a new post opens empty and creates nothing', async ({ page, request }) => {
  const before = (await recordedRequests(request)).length;

  const res = await page.goto('/posts/new');

  expect(res?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New post');
  await expect(page).toHaveTitle('New post · Mandrii Studio');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue('');
  await expect(page.getByRole('list', { name: 'Tags' }).filter({ visible: true }).getByRole('listitem')).toHaveCount(0);
  const sent = (await recordedRequests(request)).slice(before);
  expect(sent.filter((recorded) => recorded.method !== 'GET')).toEqual([]);
});

test('an unknown post gets the 404 page', async ({ page }) => {
  const res = await page.goto(`/posts/${unknownId}`);

  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});

test('a malformed id gets the 404 page without asking the API', async ({ page, request }) => {
  const before = (await recordedRequests(request)).length;

  const res = await page.goto('/posts/not-a-uuid');

  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  const sent = (await recordedRequests(request)).slice(before);
  expect(sent.filter((recorded) => recorded.path.includes('not-a-uuid'))).toEqual([]);
});

test('an API failure gets the error page, with nothing from the API', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500&route=get`);

  const res = await page.goto(`/posts/${posts.plans.id}`);

  expect(res?.status()).toBe(500);
  expect(await res?.text()).not.toContain(secretDetail);
  await expect(page.getByRole('link', { name: 'Back to posts' })).toBeVisible();
});

test.describe('the editor’s Posts link (specs/studio-editor "Back to the list")', () => {
  function postsLink(page: import('@playwright/test').Page) {
    return page.locator('main header').getByRole('link', { name: 'Posts' });
  }

  test('leads back to the list the owner came from, with its filters', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?status=draft&q=sea');
    await page.getByRole('link', { name: 'Plans', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit post');

    await expect(postsLink(page)).toHaveAttribute('href', '/?status=draft&q=sea');
    await postsLink(page).click();

    await expect(page).toHaveURL(`${servers.actions}/?status=draft&q=sea`);
  });

  test('leads to / when the editor was opened directly', async ({ page }) => {
    await page.goto(`/posts/${posts.plans.id}`);
    await page.waitForLoadState('networkidle');

    await expect(postsLink(page)).toHaveAttribute('href', '/');
  });

  for (const stored of ['//example.com/', '/posts/x', 'https://example.com/?status=draft', 'not a path']) {
    test(`ignores a stored address that isn’t this studio’s list: ${stored}`, async ({ page }) => {
      // The list stores its own address once React runs: set the foreign value after that.
      await page.goto('/');
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem('studio:list-address'))).toBe('/');
      await page.evaluate((value) => {
        sessionStorage.setItem('studio:list-address', value);
      }, stored);
      await page.goto(`/posts/${posts.plans.id}`);
      await page.waitForLoadState('networkidle');

      await expect(postsLink(page)).toHaveAttribute('href', '/');
    });
  }
});
