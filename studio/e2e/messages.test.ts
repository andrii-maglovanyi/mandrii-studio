import { expect } from '@playwright/test';
import { test } from './test.ts';
import { servers } from '../playwright.config.ts';
import { staleCursor } from './fixtures.ts';
import { activeTag } from './locators.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';

const items = 'main tbody tr';

for (const [name, address] of [
  ['an unknown status', '/?status=archived'],
  ['a repeated parameter', '/?sort=date&sort=title'],
  // Sorts the API still has but the studio no longer offers (add-studio-date-column).
  ['the retired sort createdAt', '/?sort=createdAt'],
  ['the retired sort updatedAt', '/?sort=updatedAt'],
  ['the retired sort publishedAt', '/?sort=publishedAt'],
  ['a repeated parameter with an empty value', '/?status=&status=draft'],
] as const) {
  test(`${name}: the link isn't valid, and the API isn't called`, async ({ page, request }) => {
    const before = (await recordedRequests(request)).length;

    const res = await page.goto(address);

    expect(res?.status()).toBe(200);
    await expect(page.getByText("This link isn't valid.")).toBeVisible();
    await expect(page.getByRole('link', { name: 'Show all posts' })).toHaveAttribute('href', '/');
    await expect.poll(() => listQueriesSince(request, before)).toEqual([]);
  });
}

test('empty values count as not given', async ({ page, request }) => {
  const before = (await recordedRequests(request)).length;

  await page.goto('/?status=&sort=');

  await expect.poll(() => listQueriesSince(request, before)).toEqual(['']);
  await expect(page.locator(items)).toHaveCount(3);
});

test('a page link the API rejects offers the first page with the same filters', async ({ page }) => {
  const res = await page.goto(`/?status=draft&cursor=${staleCursor}`);

  expect(res?.status()).toBe(200);
  await expect(page.getByText('This page link no longer works.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'First page' })).toHaveAttribute('href', '/?status=draft');
});

test('no posts at all', async ({ page }) => {
  await page.goto(`${servers.empty}/`);

  await expect(page.getByText('No posts yet.')).toBeVisible();
  await expect(page.locator(items)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Next page' })).toHaveCount(0);
});

test('no post matches the filters', async ({ page }) => {
  await page.goto('/?status=published');

  await expect(page.getByText('No posts match these filters.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', '/');
});

test('no post carries the tag', async ({ page }) => {
  await page.goto('/?tag=unused');

  await expect(page.getByText('No posts match these filters.')).toBeVisible();
  await expect(activeTag(page)).toHaveText('unused');
});

test('an empty later page says there are no more posts', async ({ page }) => {
  await page.goto('/?cursor=end');

  await expect(page.getByText('No more posts.')).toBeVisible();
  await expect(page.getByText('No posts yet.')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'First page' })).toHaveAttribute('href', '/');
});
