import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { recordedRequests } from './requests.ts';

// Sign out from the editor (add-owner-login specs/studio-sign-in "Sign out from the editor",
// design.md §10): the leave dialog guards unsaved work, and a Sign out made while a save, a
// publication or a first creation runs waits for it.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
  await request.post(`${fakeApi}/actions/__reset`);
});

/** The first post the fake API creates. */
const createdId = '00000000-0000-4000-8000-000000000101';

const header = (page: Page) => page.locator('main header');
const headerButton = (page: Page, name: string) => header(page).getByRole('button', { name, exact: true }).filter({ visible: true });
const accountButton = (page: Page) => page.getByRole('button', { name: /^Account/ }).filter({ visible: true });
const leaveDialog = (page: Page) => page.getByRole('alertdialog', { name: 'Leave without saving?' });
const title = (page: Page) => page.getByRole('textbox', { name: 'Title' });
const body = (page: Page) => page.getByRole('textbox', { name: 'Body' });

async function open(page: Page, path: string) {
  await page.goto(path);
  await editorHydrated(page);
}

async function chooseSignOut(page: Page) {
  await accountButton(page).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}

async function signOuts(page: Page): Promise<string[]> {
  return (await (await page.request.get(`${fakeApi}/__sign-outs`)).json()) as string[];
}

async function hasCookie(context: BrowserContext) {
  return (await context.cookies()).some((cookie) => cookie.name === '__Host-session');
}

async function expectSignedOut(page: Page) {
  await expect(page).toHaveURL(/\/sign-in\?signed-out=1$/);
  await expect(page.getByRole('main').getByText('Signed out.')).toBeVisible();
}

/** The dialog asks, with "Sign out" as its confirm, and nothing was sent. */
async function expectAsked(page: Page, context: BrowserContext) {
  await expect(leaveDialog(page)).toBeVisible();
  await expect(leaveDialog(page).getByRole('button', { name: 'Sign out' })).toBeVisible();
  expect(await signOuts(page)).toEqual([]);
  expect(await hasCookie(context)).toBe(true);
}

test('with unsaved changes the dialog’s confirm reads "Sign out"; Cancel keeps everything, confirming signs out', async ({ page, context }) => {
  await open(page, `/posts/${posts.plans.id}`);
  await title(page).fill('Plans changed');

  await chooseSignOut(page);
  await expectAsked(page, context);
  await leaveDialog(page).getByRole('button', { name: 'Cancel' }).click();

  await expect(leaveDialog(page)).toBeHidden();
  await expect(accountButton(page)).toBeFocused();
  await expect(title(page)).toHaveValue('Plans changed');
  expect(await signOuts(page)).toEqual([]);
  expect(await hasCookie(context)).toBe(true);

  await chooseSignOut(page);
  await leaveDialog(page).getByRole('button', { name: 'Sign out' }).click();
  await expectSignedOut(page);
  expect(await signOuts(page)).toHaveLength(1);
});

test('Sign out during a save, then a typed word: the dialog opens when the save ends, and nothing is sent', async ({ page, context, request }) => {
  await open(page, `/posts/${posts.plans.id}`);
  await title(page).fill('Plans changed');
  await request.post(`${fakeApi}/actions/__hold`);

  await headerButton(page, 'Save').click();
  await expect(headerButton(page, 'Saving…')).toBeVisible();
  await chooseSignOut(page);
  await body(page).pressSequentially(' more');
  await request.post(`${fakeApi}/actions/__release`);

  await expectAsked(page, context);
});

test('Sign out during a publication, then a typed word: the dialog opens when it ends, and nothing is sent', async ({ page, context, request }) => {
  await open(page, `/posts/${posts.plans.id}`);
  await request.post(`${fakeApi}/actions/__hold`);

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog', { name: 'Publish "Plans"?' }).getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(headerButton(page, 'Publish')).toBeDisabled();
  await chooseSignOut(page);
  await body(page).pressSequentially(' more');
  await request.post(`${fakeApi}/actions/__release`);

  await expectAsked(page, context);
  // The modal dialog hides the page from assistive technology, so the header is checked after it.
  await leaveDialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(headerButton(page, 'Unpublish')).toBeVisible();
});

test.describe('Sign out while a new post is first created', () => {
  async function createHeld(page: Page, request: Page['request'], tag?: string) {
    await open(page, '/posts/new');
    await title(page).fill('Sea walk');
    await body(page).fill('Cold.');
    if (tag !== undefined) await page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Add a tag' }).fill(tag);
    await request.post(`${fakeApi}/actions/__hold`);
    await headerButton(page, 'Save').click();
    await expect(headerButton(page, 'Saving…')).toBeVisible();
    await chooseSignOut(page);
    expect(await signOuts(page)).toEqual([]);
    await request.post(`${fakeApi}/actions/__release`);
  }

  test('that succeeds: the studio signs out', async ({ page, request }) => {
    await createHeld(page, request);

    await expectSignedOut(page);
    expect(await signOuts(page)).toHaveLength(1);
  });

  test('whose post is made but its tags fail: the dialog opens, and nothing is sent', async ({ page, context, request }) => {
    await request.post(`${fakeApi}/actions/__fail?id=${createdId}&route=tags&mode=500`);
    await createHeld(page, request, 'Rust');

    await expectAsked(page, context);
  });

  test('that fails: the dialog opens with "Sign out", and nothing is sent', async ({ page, context, request }) => {
    await request.post(`${fakeApi}/actions/__fail?id=new&route=create&mode=500`);
    await createHeld(page, request);

    await expectAsked(page, context);
    await leaveDialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(title(page)).toHaveValue('Sea walk');
  });
});

// A new post kept in place after a refused tags request (design.md §11): its next save or
// publication opens the post's route. A Sign out that waited for it must still run (external
// review, 2027-01-01): sign out when nothing is unsaved, else ask, and Cancel opens the post.
test.describe('Sign out while a kept new post saves or publishes', () => {
  const signedOutToast = "You're signed out. Sign in, then try again.";

  /** Creates a post whose tags request is refused as signed out, so the editor keeps it in place; then signs in again. */
  async function keepInPlace(page: Page, request: Page['request'], tagsAfter: 'none' | '500' = 'none') {
    await open(page, '/posts/new');
    await title(page).fill('Sea walk');
    await body(page).fill('Cold.');
    const tag = page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Add a tag' });
    await tag.fill('Rust');
    await tag.press('Enter');
    await request.post(`${fakeApi}/actions/__fail?id=${createdId}&route=tags&mode=401`);
    await request.post(`${fakeApi}/actions/__fail?id=${createdId}&route=get&mode=401`);
    await headerButton(page, 'Save').click();
    await expect(page.locator('[data-slot="toast"]').filter({ hasText: signedOutToast })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/posts/${createdId}$`));
    // Signed in again, in another tab.
    await request.post(`${fakeApi}/actions/__fail?id=${createdId}&route=get&mode=none`);
    await request.post(`${fakeApi}/actions/__fail?id=${createdId}&route=tags&mode=${tagsAfter}`);
  }

  test('a save that succeeds: the studio signs out instead of opening the post', async ({ page, request }) => {
    await keepInPlace(page, request);
    await request.post(`${fakeApi}/actions/__hold`);

    await headerButton(page, 'Save').click();
    await expect(headerButton(page, 'Saving…')).toBeVisible();
    await chooseSignOut(page);
    expect(await signOuts(page)).toEqual([]);
    await request.post(`${fakeApi}/actions/__release`);

    await expectSignedOut(page);
    expect(await signOuts(page)).toHaveLength(1);
  });

  test('a save whose tags fail: the dialog opens, nothing is sent, and Cancel opens the post', async ({ page, context, request }) => {
    await keepInPlace(page, request, '500');
    // A change too, so the API answers with the post and the save opens its route.
    await body(page).fill('Cold. Windy.');
    await request.post(`${fakeApi}/actions/__hold`);

    await headerButton(page, 'Save').click();
    await expect(headerButton(page, 'Saving…')).toBeVisible();
    await chooseSignOut(page);
    await request.post(`${fakeApi}/actions/__release`);

    await expectAsked(page, context);
    await leaveDialog(page).getByRole('button', { name: 'Cancel' }).click();
    // The post's route opens, as the save would have without the Sign out, and names the tag.
    await expect(page.locator('[data-slot="toast"]').filter({ hasText: 'Saved the post, but not its tags: Rust. Add them again.' })).toBeVisible();
    await expect(body(page)).toHaveValue('Cold. Windy.');
    expect(await signOuts(page)).toEqual([]);
  });

  test('a publication that succeeds: the studio signs out, once, and stays on sign-in', async ({ page, request }) => {
    await keepInPlace(page, request);
    await request.post(`${fakeApi}/actions/__hold`);

    await headerButton(page, 'Publish').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();
    await expect(headerButton(page, 'Publish')).toBeDisabled();
    await chooseSignOut(page);
    expect(await signOuts(page)).toEqual([]);
    await request.post(`${fakeApi}/actions/__release`);
    // The publication is held again after the save: release it too.
    await expect.poll(async () => {
      await request.post(`${fakeApi}/actions/__release`);
      return page.url();
    }).toMatch(/\/sign-in\?signed-out=1$/);

    await expectSignedOut(page);
    // The publication was sent and answered, and its route change didn't pull the owner back.
    await expect.poll(async () => (await recordedRequests(request)).some((recorded) => recorded.method === 'PUT' && recorded.path === `/actions/studio/posts/${createdId}/publication`)).toBe(true);
    await expectSignedOut(page);
    expect(await signOuts(page)).toHaveLength(1);
  });
});
