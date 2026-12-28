import { expect, test, type Page } from '@playwright/test';
import { listQueriesSince, recordedRequests } from './requests.ts';

test.use({ javaScriptEnabled: false });

async function choose(page: Page, choices: { status: string; sort: string; order: string }) {
  await page.getByLabel('Status').selectOption({ label: choices.status });
  await page.getByLabel('Sort by').selectOption({ label: choices.sort });
  await page.getByLabel('Order').selectOption({ label: choices.order });
  await page.getByRole('button', { name: 'Show' }).click();
  await page.waitForLoadState();
}

test('drafts, oldest created first, chosen on a page opened with a cursor', async ({ page, request }) => {
  await page.goto('/?cursor=form-start');
  const before = (await recordedRequests(request)).length;

  await choose(page, { status: 'Drafts', sort: 'Created', order: 'Oldest first' });

  expect(await listQueriesSince(request, before)).toEqual(['?status=draft&sort=createdAt&order=asc']);
  await expect(page.getByLabel('Status')).toHaveValue('draft');
  await expect(page.getByLabel('Sort by')).toHaveValue('createdAt');
  await expect(page.getByLabel('Order')).toHaveValue('asc');
  await expect(page.locator('main ol > li')).toHaveText([/Plans/]);
  await expect(page.locator('main ol > li').first()).toContainText('Created 20 Dec 2026, 09:00');
});

test('the form keeps an active tag', async ({ page, request }) => {
  await page.goto('/?tag=go');
  const before = (await recordedRequests(request)).length;

  await choose(page, { status: 'Drafts', sort: 'Last updated', order: 'Newest first' });

  expect(await listQueriesSince(request, before)).toEqual(['?status=draft&tag=go']);
});

test('the defaults send no query parameters', async ({ page, request }) => {
  await page.goto('/?status=draft&sort=createdAt');
  const before = (await recordedRequests(request)).length;

  await choose(page, { status: 'All', sort: 'Last updated', order: 'Newest first' });

  expect(await listQueriesSince(request, before)).toEqual(['']);
  await expect(page.locator('main ol > li')).toHaveCount(3);
});

test('an unknown query parameter is not sent to the API', async ({ page, request }) => {
  const before = (await recordedRequests(request)).length;

  await page.goto('/?utm_source=x&status=draft');

  expect(await listQueriesSince(request, before)).toEqual(['?status=draft']);
  await expect(page.locator('main ol > li')).toHaveText([/Plans/]);
});
