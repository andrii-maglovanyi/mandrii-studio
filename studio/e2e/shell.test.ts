import { expect, test, type Page } from '@playwright/test';
import { servers } from '../playwright.config.ts';
import { failingCountsSearch, posts } from './fixtures.ts';
import { countQueriesSince, listQueriesSince, recordedRequests } from './requests.ts';
import { openList } from './list-page.ts';

// The studio's shell (upgrade-studio-post-list design.md §7): the section rail from
// 1024 px, the status panel with counts from 1280 px, status tabs below that.

const laptop = { width: 1280, height: 800 };
const smallLaptop = { width: 1024, height: 768 };
const phone = { width: 375, height: 812 };

function statusNav(page: Page) {
  return page.getByRole('navigation', { name: 'Status' });
}

test.describe('status counts', () => {
  test.use({ viewport: laptop });

  test('follow the search: All, Drafts and Published from the counts for q', async ({ page, request }) => {
    const before = (await recordedRequests(request)).length;

    await page.goto('/?q=kyiv');

    await expect.poll(() => countQueriesSince(request, before)).toEqual(['?q=kyiv']);
    const links = statusNav(page).getByRole('link');
    await expect(links).toHaveText([/^All\s*3$/, /^Drafts\s*1$/, /^Published\s*2$/]);
  });

  test('ignore the status, keeping the tag', async ({ page, request }) => {
    const before = (await recordedRequests(request)).length;

    await openList(page, '/?status=draft&tag=go');

    await expect.poll(() => countQueriesSince(request, before)).toEqual(['?tag=go']);
  });

  test('a failing counts call gets the error page', async ({ page }) => {
    const res = await page.goto(`/?q=${failingCountsSearch}`);

    expect(res?.status()).toBe(500);
  });

  test('every load asks for the list and the counts again', async ({ request }) => {
    const before = (await recordedRequests(request)).length;

    expect((await request.get('/?tag=fresh')).status()).toBe(200);
    expect((await request.get('/?tag=fresh')).status()).toBe(200);

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?tag=fresh', '?tag=fresh']);
    await expect.poll(() => countQueriesSince(request, before)).toEqual(['?tag=fresh', '?tag=fresh']);
  });
});

test.describe('status links', () => {
  test.use({ viewport: laptop });

  test('Drafts keeps the tag and the search and drops the cursor', async ({ page, request }) => {
    await page.goto('/?tag=go&q=sea&cursor=c1');
    const before = (await recordedRequests(request)).length;

    await statusNav(page).getByRole('link', { name: /^Drafts/ }).click();

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?status=draft&tag=go&q=sea']);
    await expect(statusNav(page).getByRole('link', { name: /^Drafts/ })).toHaveAttribute('aria-current', 'page');
  });

  test('All on the default list sends no query parameters', async ({ page, request }) => {
    await page.goto('/?status=draft');
    const before = (await recordedRequests(request)).length;

    await statusNav(page).getByRole('link', { name: /^All/ }).click();

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['']);
    await expect(statusNav(page).getByRole('link', { name: /^All/ })).toHaveAttribute('aria-current', 'page');
  });

  test('an unknown query parameter is not sent to the API', async ({ page, request }) => {
    const before = (await recordedRequests(request)).length;

    await openList(page, '/?utm_source=x&status=draft');

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?status=draft']);
  });
});

test.describe('layout by width', () => {
  for (const [name, viewport, panel] of [
    ['1280 px: the status panel', laptop, true],
    ['1024 px: status tabs above the toolbar', smallLaptop, false],
    ['375 px: status tabs', phone, false],
  ] as const) {
    test(name, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/?status=published');

      await expect(statusNav(page)).toHaveCount(1);
      await expect(statusNav(page).getByRole('link', { name: /^Published/ })).toHaveAttribute('aria-current', 'page');
      const inPanel = await statusNav(page).evaluate((nav) => nav.closest('main') === null);
      expect(inPanel).toBe(panel);
    });
  }

  test('the rail at 1024 and 1280 px holds Posts, current, and no other link', async ({ page }) => {
    for (const viewport of [smallLaptop, laptop]) {
      await page.setViewportSize(viewport);
      await openList(page);

      const rail = page.getByRole('navigation', { name: 'Studio' });
      await expect(rail).toBeVisible();
      await expect(rail.getByRole('link')).toHaveCount(1);
      await expect(rail.getByRole('link', { name: 'Posts' })).toHaveAttribute('href', '/');
      await expect(rail.getByRole('link', { name: 'Posts' })).toHaveAttribute('aria-current', 'page');
      // The Theme menu's button is at the rail's foot, outside the section navigation.
      await expect(rail.getByRole('button')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Theme: System' })).toBeVisible();
      const theme = await page.getByRole('button', { name: 'Theme: System' }).boundingBox();
      expect((theme?.y ?? 0) + (theme?.height ?? 0)).toBeGreaterThan(viewport.height - 60);
    }
  });

  test('in the editor the rail marks Posts as the current section, not the current page', async ({ page }) => {
    await page.setViewportSize(laptop);
    for (const path of ['/posts/new', `${servers.actions}/posts/${posts.plans.id}`]) {
      await page.goto(path);
      // The editor itself, not the error page, which has the rail too.
      await expect(page.getByRole('textbox', { name: 'Title' }), path).toBeVisible();

      const section = page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Posts' });
      await expect(section, path).toHaveAttribute('aria-current', 'true');
      // The current section's tile is the bright orange one.
      await expect(section.locator('span').first(), path).toHaveCSS('background-color', 'rgb(234, 88, 12)');
    }
  });

  test('the 404 page has the rail with no section current', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/nothing-here');

    const rail = page.getByRole('navigation', { name: 'Studio' });
    await expect(rail.getByRole('link', { name: 'Posts' })).toBeVisible();
    await expect(rail.getByRole('link', { name: 'Posts' })).not.toHaveAttribute('aria-current', 'page');
  });

  test('a phone has no section navigation, the heading at the top, and only New post and the Theme button beside it', async ({ page }) => {
    await page.setViewportSize(phone);
    await openList(page);

    await expect(page.getByRole('navigation', { name: 'Studio' })).toBeHidden();
    const heading = page.getByRole('heading', { level: 1, name: 'Posts' });
    expect((await heading.boundingBox())?.y ?? Infinity).toBeLessThan(40);
    const row = heading.locator('xpath=..');
    await expect(row.getByRole('button').filter({ visible: true })).toHaveAccessibleName('Theme: System');
    await expect(row.getByRole('link').filter({ visible: true })).toHaveAccessibleName('New post');
  });
});
