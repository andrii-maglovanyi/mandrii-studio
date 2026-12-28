import { expect, test } from '@playwright/test';
import { activeTag } from './locators.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';

test.use({ javaScriptEnabled: false });

test('following a tag filters by its slug and keeps the other choices', async ({ page, request }) => {
  await page.goto('/?status=draft');
  const before = (await recordedRequests(request)).length;

  await page.locator('main ol > li').first().getByRole('link', { name: 'Go' }).click();
  await page.waitForLoadState();

  expect(await listQueriesSince(request, before)).toEqual(['?status=draft&tag=go']);
  await expect(activeTag(page)).toHaveText('go');
  await expect(page.getByRole('link', { name: 'Remove tag' })).toHaveAttribute('href', '/?status=draft');
});

test('removing the tag keeps the other choices', async ({ page, request }) => {
  await page.goto('/?status=draft&tag=go');
  const before = (await recordedRequests(request)).length;

  await page.getByRole('link', { name: 'Remove tag' }).click();
  await page.waitForLoadState();

  expect(await listQueriesSince(request, before)).toEqual(['?status=draft']);
  await expect(activeTag(page)).toHaveCount(0);
});

test('a tag no post carries is named, with the link that removes it', async ({ page }) => {
  await page.goto('/?tag=unused&sort=createdAt');

  await expect(activeTag(page)).toHaveText('unused');
  await expect(page.getByRole('link', { name: 'Remove tag' })).toHaveAttribute('href', '/?sort=createdAt');
});

test('a tag link drops the cursor', async ({ page }) => {
  await page.goto('/?status=draft&cursor=tag-start');

  await expect(page.locator('main ol > li').first().getByRole('link', { name: 'Go' })).toHaveAttribute(
    'href',
    '/?status=draft&tag=go',
  );
});

test('removing the tag drops the cursor', async ({ page }) => {
  await page.goto('/?status=draft&tag=go&cursor=tag-later');

  await expect(page.getByRole('link', { name: 'Remove tag' })).toHaveAttribute('href', '/?status=draft');
});
