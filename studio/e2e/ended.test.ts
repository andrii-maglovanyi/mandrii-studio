import { expect, test, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { failingCountsSearch, posts } from './fixtures.ts';

// A page whose session ended (add-owner-login specs/studio-sign-in "An ended session leads to
// sign-in", design.md §7): the cookie is still there, the API refuses it.

const ended = 'Your session has ended. Sign in again.';

test.describe('with a session the API no longer accepts', () => {
  test.use({ baseURL: servers.actions });
  test.beforeEach(async ({ request }) => {
    await request.post(`${fakeApi}/actions/__end-session`);
  });
  test.afterEach(async ({ request }) => {
    await request.post(`${fakeApi}/actions/__reset`);
  });

  /** The note, and its amber dot (mockups/ended-phone-light.png). */
  async function expectEndedNote(page: Page) {
    await expect(page).toHaveURL(/\/sign-in\?ended=1$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    const note = page.getByRole('main').getByText(ended);
    await expect(note).toBeVisible();
    await expect(page.getByTestId('note-dot')).toHaveCSS('background-color', 'rgb(217, 119, 6)');
  }

  test('the list lands on /sign-in, which says the session has ended', async ({ page }) => {
    await page.goto('/');
    await expectEndedNote(page);
  });

  test('the editor lands there too, its title included', async ({ page }) => {
    await page.goto(`/posts/${posts.plans.id}`);
    await expectEndedNote(page);
    await expect(page).toHaveTitle('Sign in · Mandrii Studio');
  });
});

test.describe('the note’s parameter', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a crafted value shows the fixed sentence and is never shown, linked or loaded', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (request) => {
      // The page's own address holds the value in its query; a request *to* the site is what counts.
      if (new URL(request.url()).hostname.endsWith('evil.example')) asked.push(request.url());
    });

    await page.goto('/sign-in?ended=https://evil.example');

    await expect(page).toHaveURL(/\/sign-in\?ended=https:\/\/evil\.example$/);
    await expect(page.getByRole('main').getByText(ended)).toBeVisible();
    expect(await page.locator('body').innerText()).not.toContain('evil.example');
    const attributes = await page.evaluate(() =>
      [...document.querySelectorAll('[href], [src], [action], [content]')].flatMap((element) =>
        ['href', 'src', 'action', 'content'].map((name) => element.getAttribute(name) ?? ''),
      ),
    );
    expect(attributes.filter((value) => value.includes('evil.example'))).toEqual([]);
    expect(asked).toEqual([]);
  });

  test('without it there is no note', async ({ page }) => {
    await page.goto('/sign-in');
    await expect(page.getByRole('button', { name: 'Email me a sign-in link' })).toBeEnabled();
    await expect(page.getByText(ended)).toHaveCount(0);
  });
});

test('a list the API fails otherwise still shows the error page', async ({ page }) => {
  const res = await page.goto(`/?q=${failingCountsSearch}`);

  expect(res?.status()).toBe(500);
  await expect(page).not.toHaveURL(/\/sign-in/);
  await expect(page.getByText(ended)).toHaveCount(0);
});
