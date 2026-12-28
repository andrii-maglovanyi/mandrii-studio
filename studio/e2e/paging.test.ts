import { expect, test } from '@playwright/test';
import { listQueriesSince, recordedRequests } from './requests.ts';

test.use({ javaScriptEnabled: false });

const items = 'main ol > li';

test('"Next page" carries the cursor and the filters; the next page links to the first', async ({ page, request }) => {
  await page.goto('/?status=draft&sort=createdAt');
  const before = (await recordedRequests(request)).length;

  await page.getByRole('link', { name: 'Next page' }).click();
  await page.waitForLoadState();

  expect(await listQueriesSince(request, before)).toEqual(['?status=draft&sort=createdAt&cursor=drafts-2']);
  await expect(page.locator(items)).toHaveText([/Hello/]);
  await expect(page.getByRole('link', { name: 'First page' })).toHaveAttribute('href', '/?status=draft&sort=createdAt');
});

test('the last page has no "Next page", and the first page no "First page"', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator(items)).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Next page' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'First page' })).toHaveCount(0);
});

test('a cursor with reserved characters reaches the API exactly', async ({ page, request }) => {
  await page.goto('/?tag=notes');
  const before = (await recordedRequests(request)).length;

  await page.getByRole('link', { name: 'Next page' }).click();
  await page.waitForLoadState();

  expect(await listQueriesSince(request, before)).toEqual(['?tag=notes&cursor=a%2Bb%2Fc%3D']);
  await expect(page.locator(items)).toHaveText([/Zebra/]);
});
