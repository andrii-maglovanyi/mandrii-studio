import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { openList } from './list-page.ts';
import { recordedRequests } from './requests.ts';
import { toastRegion } from './toast-locators.ts';

// Signed out in the editor (add-owner-login specs/studio-sign-in "An action after the session
// ended keeps the work", design.md §11): the work stays, one toast says so and links to sign-in.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const signedOut = "You're signed out. Sign in, then try again.";
const plans = `/posts/${posts.plans.id}`;
const hello = `/posts/${posts.hello.id}`;

const header = (page: Page) => page.locator('main header');
const headerButton = (page: Page, name: string) => header(page).getByRole('button', { name, exact: true }).filter({ visible: true });
const note = (page: Page, text: string) => header(page).locator('span').filter({ hasText: new RegExp(`^${text}$`) }).filter({ visible: true });
const body = (page: Page) => page.getByRole('textbox', { name: 'Body' });
const toasts = (page: Page) => page.locator('[data-slot="toast"]');
const signedOutToast = (page: Page) => toasts(page).filter({ hasText: signedOut });

async function open(page: Page, path: string) {
  await page.goto(path);
  await editorHydrated(page);
}

/** The actions API's writes after the first `since` requests, as `METHOD /path`. */
async function writesSince(request: APIRequestContext, since: number) {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.method !== 'GET' && recorded.path.startsWith('/actions/studio/'))
    .map((recorded) => `${recorded.method} ${recorded.path.slice('/actions'.length)}`);
}

async function expectKept(page: Page, text: string) {
  await expect(signedOutToast(page)).toBeVisible();
  await expect(body(page)).toHaveValue(text);
  await expect(note(page, 'Unsaved changes')).toBeVisible();
}

test('with the cookie gone, Save sends nothing, keeps the edit unsaved and shows the toast', async ({ page, context, request }) => {
  await open(page, plans);
  await body(page).fill('Ideas for 2027, and a trip.');
  await context.clearCookies({ name: '__Host-session' });
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Save').click();

  await expectKept(page, 'Ideas for 2027, and a trip.');
  expect(await writesSince(request, since)).toEqual([]);
});

test('after the session ended, Save keeps the body and offers to sign in in a new tab', async ({ page, request }) => {
  await open(page, plans);
  await body(page).fill('Ideas for 2027, and a trip.');
  await request.post(`${fakeApi}/actions/__end-session`);

  await headerButton(page, 'Save').click();

  await expectKept(page, 'Ideas for 2027, and a trip.');
  // Base UI keeps an urgent toast out of the accessibility tree until it is focused (toast-locators.ts).
  const link = signedOutToast(page).locator('a').filter({ hasText: /^Sign in \(opens in a new tab\)$/ });
  await expect(link).toHaveAttribute('href', '/sign-in');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /\bnoopener\b/);
  await expect(signedOutToast(page)).toHaveCount(1);
});

// Second code review (2027-01-01): the whole way back, through the toast's new tab and a new link,
// with the new session the API gives, not a reset of the old one.
test('signed in again through the toast’s tab and a new link, Save sends the earlier text and the toast goes', async ({ page, context, request }) => {
  await open(page, plans);
  await body(page).fill('Ideas for 2027, and a trip.');
  await request.post(`${fakeApi}/actions/__end-session`);
  await headerButton(page, 'Save').click();
  await expect(signedOutToast(page)).toBeVisible();

  const [signIn] = await Promise.all([context.waitForEvent('page'), signedOutToast(page).getByRole('link', { name: /^Sign in/, includeHidden: true }).click()]);
  await expect(signIn).toHaveURL(/\/sign-in$/);
  const field = signIn.getByRole('textbox', { name: 'Email' });
  const send = signIn.getByRole('button', { name: 'Email me a sign-in link' });
  await expect(send).toBeEnabled();
  await field.fill('owner@example.com');
  await send.click();
  await expect(signIn.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  // The email's link, opened in a new tab of the same browser.
  const link = await context.newPage();
  await link.goto(`/sign-in/link#r${'1'.repeat(42)}`);
  await expect(link.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  await link.getByRole('button', { name: 'Sign in' }).click();
  await expect(link.getByRole('heading', { level: 1 })).toHaveText('Posts');
  const cookie = (await context.cookies()).find((each) => each.name === '__Host-session');
  expect(cookie?.value).toMatch(/^studio-page-test-renewed-session-/);

  await page.bringToFront();
  await expectKept(page, 'Ideas for 2027, and a trip.');
  const since = (await recordedRequests(request)).length;
  await headerButton(page, 'Save').click();

  await expect(note(page, 'Saved')).toBeVisible();
  expect(await writesSince(request, since)).toEqual([`PATCH /studio/posts/${posts.plans.id}`]);
  const patch = (await recordedRequests(request)).slice(since).find((recorded) => recorded.method === 'PATCH');
  expect(patch?.body).toEqual({ body: 'Ideas for 2027, and a trip.' });
  await expect(signedOutToast(page)).toHaveCount(0);
});

// Third code review (2027-01-01): a save the API partly took has a session again, so the
// signed-out toast goes even when the tags fail for another reason.
test('signed in again, a save whose change is taken and tags fail closes the toast a refused publication left', async ({ page, request }) => {
  await open(page, hello);
  await request.post(`${fakeApi}/actions/__end-session`);
  await headerButton(page, 'Unpublish').click();
  await page.getByRole('alertdialog', { name: 'Unpublish "Hello"?' }).getByRole('button', { name: 'Unpublish' }).click();
  await expect(signedOutToast(page)).toBeVisible();

  await request.post(`${fakeApi}/actions/__reset`);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&route=tags&mode=500`);
  await body(page).fill('Hello, again.');
  const tag = page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Add a tag' });
  await tag.fill('Rust');
  await tag.press('Enter');
  await headerButton(page, 'Save').click();

  await expect(toasts(page).filter({ hasText: "Couldn't save the tags. Try again." })).toBeVisible();
  await expect(signedOutToast(page)).toHaveCount(0);
});

test('signed out in another tab, Save in this one keeps the edit and shows the toast', async ({ page, context }) => {
  await open(page, plans);
  await body(page).fill('Ideas for 2027, and a trip.');
  const other = await context.newPage();
  await openList(other);
  await other.getByRole('button', { name: /^Account/ }).filter({ visible: true }).click();
  await other.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(other).toHaveURL(/\/sign-in\?signed-out=1$/);

  await headerButton(page, 'Save').click();

  await expectKept(page, 'Ideas for 2027, and a trip.');
});

test('“Save and publish” whose save is refused shows only the signed-out toast', async ({ page, request }) => {
  await open(page, plans);
  await body(page).fill('Ready.');
  await request.post(`${fakeApi}/actions/__end-session`);

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(signedOutToast(page)).toBeVisible();
  await expect(toasts(page)).toHaveCount(1);
  await expect(toastRegion(page)).not.toContainText('Not published');
  await expect(headerButton(page, 'Publish')).toBeVisible();
});

test('Unpublish refused keeps the post published, with the signed-out toast', async ({ page, request }) => {
  await open(page, hello);
  await request.post(`${fakeApi}/actions/__end-session`);

  await headerButton(page, 'Unpublish').click();
  await page.getByRole('alertdialog', { name: 'Unpublish "Hello"?' }).getByRole('button', { name: 'Unpublish' }).click();

  await expect(signedOutToast(page)).toBeVisible();
  await expect(toasts(page)).toHaveCount(1);
  await expect(headerButton(page, 'Unpublish')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Post details' }).getByText('Published', { exact: true })).toBeVisible();
});

// The toast a refused publication change left is closed by the next action the API accepts,
// not only by a save (which closes its own failures anyway).
test('signed in again, an Unpublish that works closes the toast a refused one left', async ({ page, request }) => {
  await open(page, hello);
  await request.post(`${fakeApi}/actions/__end-session`);
  const unpublish = async () => {
    await headerButton(page, 'Unpublish').click();
    await page.getByRole('alertdialog', { name: 'Unpublish "Hello"?' }).getByRole('button', { name: 'Unpublish' }).click();
  };
  await unpublish();
  await expect(signedOutToast(page)).toBeVisible();

  await request.post(`${fakeApi}/actions/__reset`);
  await unpublish();

  await expect(headerButton(page, 'Publish')).toBeVisible();
  await expect(signedOutToast(page)).toHaveCount(0);
});

// Second code review (2027-01-01): any publication the API accepted closes it, one whose post
// couldn't be read again too.
test('signed in again, an Unpublish that works but can’t reread the post closes the toast too', async ({ page, request }) => {
  await open(page, hello);
  await request.post(`${fakeApi}/actions/__end-session`);
  const unpublish = async () => {
    await headerButton(page, 'Unpublish').click();
    await page.getByRole('alertdialog', { name: 'Unpublish "Hello"?' }).getByRole('button', { name: 'Unpublish' }).click();
  };
  await unpublish();
  await expect(signedOutToast(page)).toBeVisible();

  await request.post(`${fakeApi}/actions/__reset`);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&route=get&mode=500`);
  await unpublish();

  await expect(toasts(page).filter({ hasText: 'Unpublished "Hello", but its details couldn\'t be refreshed. Reload to update them.' })).toBeVisible();
  await expect(signedOutToast(page)).toHaveCount(0);
});
