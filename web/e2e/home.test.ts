import { expect, test } from '@playwright/test';
import { fakeApiPort, servers } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

// Successful pages must work from the server's HTML alone (spec: "Pages are rendered on the server").
test.use({ javaScriptEnabled: false });

async function recordedRequests(): Promise<RecordedRequest[]> {
  const res = await fetch(`http://127.0.0.1:${fakeApiPort}/__requests`);
  return (await res.json()) as RecordedRequest[];
}

test('the home page has an English document, the site title and one h1', async ({ page }) => {
  const res = await page.goto('/');

  expect(res?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Mandrii');
  await expect(page.locator('h1')).toHaveCount(1);
});

test('lists published posts newest first, with links, London dates and tag names', async ({ page }) => {
  const res = await page.goto('/');

  expect(res?.status()).toBe(200);
  const posts = page.locator('main article');
  await expect(posts).toHaveCount(2);

  const second = posts.nth(0);
  await expect(second.getByRole('link', { name: 'Second post' })).toHaveAttribute('href', '/posts/second-post');
  await expect(second.locator('time')).toHaveAttribute('datetime', '2027-01-05T09:00:00.000Z');
  await expect(second.locator('time')).toHaveText('5 January 2027');
  await expect(second).toContainText('Go');
  await expect(second).toContainText('Notes');

  const first = posts.nth(1);
  await expect(first.getByRole('link', { name: 'First post' })).toHaveAttribute('href', '/posts/first-post');
  await expect(first.locator('time')).toHaveText('1 January 2027');
});

test('names a post without a title by its date, once, with its tags', async ({ page }) => {
  const res = await page.goto('/?cursor=untitled-probe');

  expect(res?.status()).toBe(200);
  const posts = page.locator('main article');
  const untitled = posts.nth(0);
  const link = untitled.getByRole('link');
  await expect(link).toHaveText('27 December 2026');
  await expect(link).toHaveAttribute('href', '/posts/untitled');
  await expect(link.locator('time')).toHaveAttribute('datetime', '2026-12-27T23:30:00.000Z');
  await expect(untitled.getByText('27 December 2026')).toHaveCount(1);
  // The tags come right after the heading, with no date line between.
  await expect(untitled.locator('h2 + p')).toHaveText('Sea');
  // A titled post in the same list keeps its title and date line.
  await expect(posts.nth(1).getByRole('link', { name: 'First post' })).toBeVisible();
  await expect(posts.nth(1).locator('time')).toHaveText('1 January 2027');
});

test('says there are no posts yet when the API has none', async ({ page }) => {
  const res = await page.goto(`${servers.empty}/`);

  expect(res?.status()).toBe(200);
  await expect(page.getByRole('main')).toContainText('No posts yet.');
  await expect(page.locator('main article')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Older posts' })).toHaveCount(0);
});

test('ignores query parameters other than cursor on the first page', async ({ page }) => {
  const res = await page.goto('/?utm_source=telegram&fbclid=abc');

  expect(res?.status()).toBe(200);
  await expect(page.locator('main article').first()).toContainText('Second post');
});

test('sends the API only the cursor, in exactly one request', async ({ page }) => {
  // A cursor no other test uses, so this page's API call is a cache miss we can count.
  const before = (await recordedRequests()).length;
  const res = await page.goto('/?cursor=utm-probe&utm_source=telegram&fbclid=abc');

  expect(res?.status()).toBe(200);
  await expect(page.locator('main article')).toContainText('First post');
  expect((await recordedRequests()).slice(before)).toEqual([{ method: 'GET', path: '/posts', query: '?cursor=utm-probe' }]);
});
