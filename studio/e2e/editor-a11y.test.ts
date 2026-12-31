import { expect, test } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';

// Accessible fields and save note (specs/studio-editor "Editor fields and tabs are
// accessible", add-studio-post-editor design.md §6). The tabs are tested with the preview (7.3).
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
// A test that holds the API's answers and fails before releasing them leaves nothing waiting.
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
});

const plans = `/posts/${posts.plans.id}`;

test('the frameless title and body are named Title and Body', async ({ page }) => {
  await page.goto(plans);

  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Plans');
  // A multi-line field: a textarea, not an input.
  await expect(page.getByRole('textbox', { name: 'Body', exact: true })).toHaveJSProperty('tagName', 'TEXTAREA');
});

test('a field with a problem is marked invalid and described by its message', async ({ page }) => {
  await page.goto(plans);
  await editorHydrated(page);
  const title = page.getByRole('textbox', { name: 'Title' });
  const slug = page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Slug' });

  await expect(title).not.toHaveAttribute('aria-invalid');
  await title.fill('a'.repeat(201));
  await slug.fill('Bad Slug');
  await page.locator('main header').getByRole('button', { name: 'Save', exact: true }).click();

  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(title).toHaveAccessibleDescription('Use at most 200 characters.');
  await expect(slug).toHaveAttribute('aria-invalid', 'true');
  await expect(slug).toHaveAccessibleDescription('Use lowercase letters a-z, digits and single hyphens.');

  await title.fill('Plans');
  await expect(title).not.toHaveAttribute('aria-invalid');
  await expect(title).toHaveAccessibleDescription('');
});

test('the save note is a polite status, changing from Unsaved changes to Saving… to Saved', async ({ page, request }) => {
  await page.goto(plans);
  await editorHydrated(page);
  const status = page.locator('main header').getByRole('status').filter({ visible: true });
  await request.post(`${fakeApi}/actions/__hold`);

  await expect(status).toHaveText('Saved');
  await expect(status).not.toHaveAttribute('aria-live', 'assertive');
  await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
  await expect(status).toHaveText('Unsaved changes');
  await page.locator('main header').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(status).toHaveText('Saving…');
  await request.post(`${fakeApi}/actions/__release`);
  await expect(status).toHaveText('Saved');
  // Not an alert: the note is announced politely.
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
});

test('on a phone the status line carries the note as a status', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto(plans);
  await editorHydrated(page);

  await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
  await expect(page.locator('main header').getByRole('status').filter({ visible: true })).toHaveText('Unsaved changes');
});
