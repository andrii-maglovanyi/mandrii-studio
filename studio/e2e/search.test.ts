import { expect, type Page } from '@playwright/test';
import { test } from './test.ts';
import { fakeApi } from '../playwright.config.ts';
import { posts, staleCursor } from './fixtures.ts';
import { activeTag } from './locators.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';

// The search field (upgrade-studio-post-list design.md §5) and the search in links.

function field(page: Page) {
  return page.getByRole('searchbox', { name: 'Search posts' });
}

function statusLink(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: new RegExp(`^${name}`) });
}

test('typing searches after a pause, trimmed, keeping the other choices, focus and caret, with no history entry', async ({
  page,
  request,
}) => {
  await page.goto('/?status=draft&sort=title&cursor=c1');
  const before = (await recordedRequests(request)).length;
  const historyLength = await page.evaluate(() => history.length);

  await field(page).click();
  await field(page).pressSequentially(' sea walk ', { delay: 20 });

  await expect.poll(() => listQueriesSince(request, before)).toEqual(['?status=draft&q=sea%20walk&sort=title']);
  await expect(page).toHaveURL(/\/\?status=draft&q=sea%20walk&sort=title$/);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue(' sea walk ');
  const caret = await field(page).evaluate((el: HTMLInputElement) => el.selectionStart);
  expect(caret).toBe(10);
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
});

test('rapid typing sends one search', async ({ page, request }) => {
  // The page's timers stand still until the test moves them, so the pause is exact.
  await page.clock.install();
  await page.goto('/');
  const before = (await recordedRequests(request)).length;

  await field(page).pressSequentially('sea');
  expect(await listQueriesSince(request, before)).toEqual([]);
  await page.clock.runFor(1000);

  await expect.poll(() => listQueriesSince(request, before)).toEqual(['?q=sea']);
  await page.clock.runFor(1000);
  await expect(page).toHaveURL(/\?q=sea$/);
  expect(await listQueriesSince(request, before)).toEqual(['?q=sea']);
});

test('emptying the field, or leaving only spaces, removes the search', async ({ page, request }) => {
  await page.goto('/?q=sea');
  const before = (await recordedRequests(request)).length;

  await field(page).fill('   ');

  await expect.poll(() => listQueriesSince(request, before)).toEqual(['']);
  await expect(page).toHaveURL(/\/$/);
});

test('Enter searches at once', async ({ page, request }) => {
  // The page's clock stands still, so the typing pause never ends: only Enter can search.
  await page.clock.install();
  await page.goto('/');
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  const before = (await recordedRequests(request)).length;

  await field(page).fill('sea');
  await field(page).press('Enter');

  await expect.poll(() => listQueriesSince(request, before)).toEqual(['?q=sea']);
});

test('a search with spaces around it in the address shows in the field without them', async ({ page }) => {
  await page.goto('/?q=%20sea%20');

  await expect(field(page)).toHaveValue('sea');
});

test('the field takes at most 100 characters', async ({ page }) => {
  await page.goto('/');

  await expect(field(page)).toHaveAttribute('maxlength', '100');
});

test('the field follows Back and Forward', async ({ page }) => {
  // Typing replaces the history entry; Clear search, a link, adds one.
  await page.goto('/?status=draft&q=sea%20walk');
  await expect(field(page)).toHaveValue('sea walk');
  await page.getByRole('link', { name: 'Clear search' }).click();
  await expect(page).toHaveURL(/\?status=draft$/);
  await expect(field(page)).toHaveValue('');

  await page.goBack();
  await expect(page).toHaveURL(/q=sea%20walk$/);
  await expect(field(page)).toHaveValue('sea walk');
  await page.goForward();
  await expect(page).toHaveURL(/\?status=draft$/);
  await expect(field(page)).toHaveValue('');
});

test('searching, then following a status, keeps the search in both entries', async ({ page }) => {
  await page.goto('/');
  await field(page).fill('sea');
  await field(page).press('Enter');
  await expect(page).toHaveURL(/\?q=sea$/);
  await statusLink(page, 'Drafts').click();
  await expect(page).toHaveURL(/\?status=draft&q=sea$/);

  await page.goBack();
  await expect(page).toHaveURL(/\?q=sea$/);
  await expect(field(page)).toHaveValue('sea');
  await page.goForward();
  await expect(field(page)).toHaveValue('sea');
});

test('a status link followed during the pause wins over the pending search', async ({ page, request }) => {
  await page.clock.install();
  await page.goto('/');
  const before = (await recordedRequests(request)).length;

  await field(page).pressSequentially('sea');
  await statusLink(page, 'Drafts').click();

  await expect(page).toHaveURL(/\?status=draft$/);
  await page.clock.runFor(1000);
  await expect(page).toHaveURL(/\?status=draft$/);
  expect((await listQueriesSince(request, before)).filter((query) => query.includes('q='))).toEqual([]);
});

test.describe('search values in the address', () => {
  test('a blank search is not sent', async ({ page, request }) => {
    for (const q of ['%20%20', '%09']) {
      const before = (await recordedRequests(request)).length;
      await page.goto(`/?q=${q}`);
      expect(await listQueriesSince(request, before)).toEqual(['']);
    }
  });

  test('101 letters is not a valid link, 51 emoji is', async ({ page, request }) => {
    let before = (await recordedRequests(request)).length;
    await page.goto(`/?q=${'a'.repeat(101)}`);
    await expect(page.getByText("This link isn't valid.")).toBeVisible();
    expect(await listQueriesSince(request, before)).toEqual([]);

    before = (await recordedRequests(request)).length;
    await page.goto(`/?q=${encodeURIComponent('😀'.repeat(51))}`);
    await expect(page.getByText("This link isn't valid.")).toHaveCount(0);
    expect(await listQueriesSince(request, before)).toEqual([`?q=${encodeURIComponent('😀'.repeat(51))}`]);
  });

  test('a NUL is not a valid link', async ({ page, request }) => {
    const before = (await recordedRequests(request)).length;

    await page.goto('/?q=a%00b');

    await expect(page.getByText("This link isn't valid.")).toBeVisible();
    expect(await listQueriesSince(request, before)).toEqual([]);
  });
});

test('no results names the search and clears it, keeping the status', async ({ page, request }) => {
  await page.goto('/?status=draft&q=sea%20walk');

  await expect(page.getByText('No posts match "sea walk".')).toBeVisible();
  const before = (await recordedRequests(request)).length;
  await page.getByRole('link', { name: 'Clear search' }).click();

  await expect.poll(() => listQueriesSince(request, before)).toEqual(['?status=draft']);
});

test('Next page carries the search with the other choices', async ({ page, request }) => {
  await page.goto('/?status=draft&q=sea&sort=title');
  const before = (await recordedRequests(request)).length;

  await page.getByRole('link', { name: 'Next page' }).click();

  await expect.poll(() => listQueriesSince(request, before)).toEqual(['?status=draft&q=sea&sort=title&cursor=sea-2']);
  await expect(page.locator('main tbody tr')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'First page' })).toHaveAttribute('href', '/?status=draft&q=sea&sort=title');
});

test('a rejected page link offers the first page with the search', async ({ page }) => {
  await page.goto(`/?status=draft&q=sea&cursor=${staleCursor}`);

  await expect(page.getByText('This page link no longer works.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'First page' })).toHaveAttribute('href', '/?status=draft&q=sea');
});

test.describe('the tag chip', () => {
  test('following a tag keeps the status and the search, and the chip names it', async ({ page, request }) => {
    await page.goto('/?status=draft&q=sea');
    const before = (await recordedRequests(request)).length;

    await page.locator('main tbody tr').first().getByRole('link', { name: 'Go' }).click();

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?status=draft&tag=go&q=sea']);
    await expect(activeTag(page)).toHaveText('go');
  });

  test('removing the tag keeps the status and the search', async ({ page, request }) => {
    await page.goto('/?status=draft&tag=go&q=sea');
    const before = (await recordedRequests(request)).length;

    await page.getByRole('link', { name: 'Remove tag' }).click();

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?status=draft&q=sea']);
    await expect(activeTag(page)).toHaveCount(0);
  });

  test('a tag no post carries is named, with the control that removes it', async ({ page }) => {
    await page.goto('/?tag=unused');

    await expect(page.getByText('No posts match these filters.')).toBeVisible();
    await expect(activeTag(page)).toHaveText('unused');
    await expect(page.getByRole('link', { name: 'Remove tag' })).toHaveAttribute('href', '/');
  });
});

test('the list shows the search results', async ({ page }) => {
  await page.goto('/?q=sea');

  await expect(page.locator('main tbody tr')).toHaveCount(2);
  await expect(page.locator('main tbody tr').first()).toContainText(posts.plans.title);
});

test.describe('searches while a navigation is in flight', () => {
  test.afterEach(async ({ request }) => {
    await request.post(`${fakeApi}/__list-release`);
  });

  test('typing then deleting a letter during a slow search ends on the field’s text', async ({ page, request }) => {
    await page.goto('/?q=sea');
    await request.post(`${fakeApi}/__list-hold`);
    const before = (await recordedRequests(request)).length;

    await field(page).press('End');
    await field(page).press('b');
    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?q=seab']);
    await field(page).press('Backspace');
    // Both searches are in flight before either is answered; then they're answered in order.
    await expect.poll(() => listQueriesSince(request, before), { timeout: 10_000 }).toEqual(['?q=seab', '?q=sea']);
    const released = await request.post(`${fakeApi}/__list-release`);
    expect(((await released.json()) as { released: number }).released).toBe(2);

    await expect(page).toHaveURL(/\?q=sea$/, { timeout: 10_000 });
    await expect(field(page)).toHaveValue('sea');
    await expect(page).toHaveURL(/\?q=sea$/);
  });

  test('Back during the pause wins over the pending search', async ({ page }) => {
    await page.clock.install();
    await page.goto('/');
    await field(page).fill('sea');
    await field(page).press('Enter');
    await expect(page).toHaveURL(/\?q=sea$/);
    await statusLink(page, 'Drafts').click();
    await expect(page).toHaveURL(/\?status=draft&q=sea$/);

    await field(page).press('End');
    await field(page).pressSequentially('x');
    await page.goBack();
    await expect(page).toHaveURL(/\?q=sea$/);
    await page.clock.runFor(1000);

    await expect(page).toHaveURL(/\?q=sea$/);
    await expect(field(page)).toHaveValue('sea');
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the search form sends the default sort as nothing, and a title sort as itself', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('searchbox', { name: 'Search posts' }).fill('sea');
    await page.getByRole('searchbox', { name: 'Search posts' }).press('Enter');
    await expect(page).toHaveURL(/\/\?q=sea$/);

    await page.goto('/?sort=title');
    await page.getByRole('searchbox', { name: 'Search posts' }).fill('sea');
    await page.getByRole('searchbox', { name: 'Search posts' }).press('Enter');
    await expect(page).toHaveURL(/\/\?sort=title&q=sea$/);
  });
});
