import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { recordedRequests } from './requests.ts';

// Partly done actions (add-owner-login specs/studio-sign-in "An action after the session ended
// keeps the work", design.md §11): one request of an action is refused with 401; what the API
// accepted stays accepted, the rest stays unsaved, and nothing after the refused step is sent.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
  await request.post(`${fakeApi}/actions/__reset`);
});

const signedOut = "You're signed out. Sign in, then try again.";
/** The first post the fake API creates. */
const createdId = '00000000-0000-4000-8000-000000000101';
const plans = `/posts/${posts.plans.id}`;

const header = (page: Page) => page.locator('main header');
const headerButton = (page: Page, name: string) => header(page).getByRole('button', { name, exact: true }).filter({ visible: true });
const note = (page: Page, text: string) => header(page).locator('span').filter({ hasText: new RegExp(`^${text}$`) }).filter({ visible: true });
const details = (page: Page) => page.getByRole('complementary', { name: 'Post details' });
const title = (page: Page) => page.getByRole('textbox', { name: 'Title' });
const body = (page: Page) => page.getByRole('textbox', { name: 'Body' });
const toasts = (page: Page) => page.locator('[data-slot="toast"]');

async function open(page: Page, path: string) {
  await page.goto(path);
  await editorHydrated(page);
}

async function addTag(page: Page, name: string) {
  const input = details(page).getByRole('textbox', { name: 'Add a tag' });
  await input.fill(name);
  await input.press('Enter');
}

/** Marks this editor's <main>: a remount (a page load or a route render) replaces it, and the mark is gone. */
async function markEditor(page: Page) {
  await page.locator('main').evaluate((main) => {
    main.dataset.kept = '1';
  });
}
const editorKept = (page: Page) => page.locator('main[data-kept="1"]');

/** The actions API's writes after the first `since` requests, as `METHOD /path`. */
async function writesSince(request: APIRequestContext, since: number) {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.method !== 'GET' && recorded.path.startsWith('/actions/studio/'))
    .map((recorded) => `${recorded.method} ${recorded.path.slice('/actions'.length)}`);
}

/**
 * The session ends at this request: it and every later read of the post get 401, as a reload of
 * the editor would (its refresh() or a route change would then land on sign-in).
 */
async function endSessionAt(request: APIRequestContext, id: string, route: 'change' | 'tags' | 'post') {
  await request.post(`${fakeApi}/actions/__fail?id=${id}&route=${route}&mode=401`);
  await request.post(`${fakeApi}/actions/__fail?id=${id}&route=get&mode=401`);
}

async function storedPost(request: APIRequestContext, id: string) {
  const res = await request.get(`${fakeApi}/actions/__post?id=${id}`);
  return (await res.json()) as { title: string | null; slug: string; body: string; status: string; tags: { name: string }[] };
}

test('a refused change sends no tags request', async ({ page, request }) => {
  await open(page, plans);
  await body(page).fill('Ideas for 2027, and a trip.');
  await addTag(page, 'Rust');
  await endSessionAt(request, posts.plans.id, 'change');
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Save').click();

  await expect(toasts(page).filter({ hasText: signedOut })).toBeVisible();
  expect(await writesSince(request, since)).toEqual([`PATCH /studio/posts/${posts.plans.id}`]);
  await expect(note(page, 'Unsaved changes')).toBeVisible();
});

test('a change accepted and its tags refused: the body is saved, the tags not, and the editor stays', async ({ page, request }) => {
  await open(page, plans);
  await markEditor(page);
  await body(page).fill('Ideas for 2027, and a trip.');
  await addTag(page, 'Rust');
  await endSessionAt(request, posts.plans.id, 'tags');

  await headerButton(page, 'Save').click();

  await expect(toasts(page).filter({ hasText: signedOut })).toBeVisible();
  await expect(note(page, 'Unsaved changes')).toBeVisible();
  await expect(editorKept(page)).toHaveCount(1);
  expect((await storedPost(request, posts.plans.id)).body).toBe('Ideas for 2027, and a trip.');
  // Only the tag is unsaved: removing it leaves nothing to save.
  await details(page).getByRole('button', { name: 'Remove tag Rust' }).click();
  await expect(note(page, 'Saved')).toBeVisible();
});

test.describe('a new post created, its tags refused', () => {
  async function createWithTag(page: Page, request: APIRequestContext, postTitle: string) {
    await open(page, '/posts/new');
    await markEditor(page);
    if (postTitle !== '') await title(page).fill(postTitle);
    await body(page).fill('Cold.');
    await addTag(page, 'Rust');
    await endSessionAt(request, createdId, 'tags');
    await headerButton(page, 'Save').click();
    await expect(toasts(page).filter({ hasText: signedOut })).toBeVisible();
  }

  test('the editor stays, becomes the post’s, and only the tag is unsaved', async ({ page, request }) => {
    await createWithTag(page, request, 'Sea walk');

    await expect(editorKept(page)).toHaveCount(1);
    await expect(page).toHaveURL(new RegExp(`/posts/${createdId}$`));
    await expect(page).toHaveTitle('Sea walk · Mandrii Studio');
    await expect(header(page)).toContainText('Edit post');
    await expect(header(page)).not.toContainText('New post');
    // As the API stored it: another post has sea-walk, so it numbered this one.
    await expect(details(page).getByRole('textbox', { name: 'Slug' })).toHaveValue((await storedPost(request, createdId)).slug);
    await expect(note(page, 'Unsaved changes')).toBeVisible();
    await details(page).getByRole('button', { name: 'Remove tag Rust' }).click();
    await expect(note(page, 'Saved')).toBeVisible();
  });

  test('an untitled one keeps the API’s slug: signed in again, Save sends the tags and no slug', async ({ page, request }) => {
    await createWithTag(page, request, '');
    const stored = await storedPost(request, createdId);
    await expect(details(page).getByRole('textbox', { name: 'Slug' })).toHaveValue(stored.slug);

    await request.post(`${fakeApi}/actions/__reset`);
    // The reset forgot the created post; put back what the API had stored.
    await page.request.post(`${fakeApi}/actions/studio/posts`, { data: { body: 'Cold.', slug: stored.slug }, headers: { authorization: 'Bearer studio-page-test-session-token' } });
    const since = (await recordedRequests(request)).length;
    await headerButton(page, 'Save').click();

    await expect(note(page, 'Saved')).toBeVisible();
    expect(await writesSince(request, since)).toEqual([`PUT /studio/posts/${createdId}/tags`]);
  });

  test('the next save goes through the first-save handoff: read-only while it runs, then focus and its toast kept', async ({ page, request }) => {
    await createWithTag(page, request, 'Sea walk');
    // Signed in again: the post reads again, and this time its tags fail otherwise.
    await request.post(`${fakeApi}/actions/__fail?id=${createdId}&route=get&mode=none`);
    await request.post(`${fakeApi}/actions/__fail?id=${createdId}&route=tags&mode=500`);
    await body(page).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Windy.');
    await request.post(`${fakeApi}/actions/__hold`);

    await page.keyboard.press('ControlOrMeta+s');

    await expect(headerButton(page, 'Saving…')).toBeVisible();
    await expect(title(page)).not.toBeEditable();
    await expect(body(page)).not.toBeEditable();
    await request.post(`${fakeApi}/actions/__release`);
    // The post's route shows it as the API has it, so the toast names the tag that didn't save.
    await expect(toasts(page).filter({ hasText: 'Saved the post, but not its tags: Rust. Add them again.' })).toBeVisible();
    await expect(editorKept(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/posts/${createdId}$`));
    await expect(body(page)).toHaveValue('Cold. Windy.');
    await expect(body(page)).toBeFocused();
  });
});

test.describe('a new post kept in place, then its next action', () => {
  // Second code review (2027-01-01): the kept post's next success opens its route, which shows
  // the post as the API has it, so nothing typed meanwhile may be lost and nothing refused dropped.
  async function keepInPlace(page: Page, request: APIRequestContext) {
    await open(page, '/posts/new');
    await markEditor(page);
    await title(page).fill('Sea walk');
    await body(page).fill('Cold.');
    await addTag(page, 'Rust');
    await endSessionAt(request, createdId, 'tags');
    await headerButton(page, 'Save').click();
    await expect(toasts(page).filter({ hasText: signedOut })).toBeVisible();
    // Signed in again: the post reads again.
    await request.post(`${fakeApi}/actions/__fail?id=${createdId}&route=get&mode=none`);
  }

  test('left and come back with Back: the post’s own editor, as the API has it, not a blank new post', async ({ page, request }) => {
    await keepInPlace(page, request);
    await details(page).getByRole('button', { name: 'Remove tag Rust' }).click();
    await expect(note(page, 'Saved')).toBeVisible();

    await header(page).getByRole('link', { name: 'Posts' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Posts' })).toBeVisible();
    await page.goBack();

    await expect(page).toHaveURL(new RegExp(`/posts/${createdId}$`));
    await editorHydrated(page);
    await expect(header(page)).toContainText('Edit post');
    await expect(title(page)).toHaveValue('Sea walk');
    await expect(body(page)).toHaveValue('Cold.');
  });

  test('while its publication runs, the fields can’t change', async ({ page, request }) => {
    await keepInPlace(page, request);
    // Nothing unsaved, so Publish sends only the publication.
    await details(page).getByRole('button', { name: 'Remove tag Rust' }).click();
    await expect(note(page, 'Saved')).toBeVisible();
    await request.post(`${fakeApi}/actions/__hold`);

    await headerButton(page, 'Publish').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(headerButton(page, 'Publish')).toBeDisabled();

    await expect(title(page)).not.toBeEditable();
    await expect(body(page)).not.toBeEditable();
    await expect(details(page).getByRole('textbox', { name: 'Add a tag' })).not.toBeEditable();
    await request.post(`${fakeApi}/actions/__release`);
    await expect(editorKept(page)).toHaveCount(0);
    await expect(body(page)).toHaveValue('Cold.');
  });

  test('a save whose change is accepted and its tags refused again: the editor stays, the tag unsaved', async ({ page, request }) => {
    await keepInPlace(page, request);
    await body(page).fill('Cold. Windy.');
    const since = (await recordedRequests(request)).length;

    await headerButton(page, 'Save').click();

    // The first refusal's toast is still up, so wait for the requests, then for the save to end.
    await expect.poll(() => writesSince(request, since)).toEqual([`PATCH /studio/posts/${createdId}`, `PUT /studio/posts/${createdId}/tags`]);
    await expect(headerButton(page, 'Save')).toBeVisible();
    await expect(toasts(page).filter({ hasText: signedOut })).toBeVisible();
    await expect(editorKept(page)).toHaveCount(1);
    await expect(body(page)).toHaveValue('Cold. Windy.');
    await expect(details(page).getByRole('button', { name: 'Remove tag Rust' })).toBeVisible();
    await expect(note(page, 'Unsaved changes')).toBeVisible();
  });
});

test('a new post’s Publish: created, its publication refused, the editor stays at the draft', async ({ page, request }) => {
  await open(page, '/posts/new');
  await markEditor(page);
  await title(page).fill('Sea walk');
  await endSessionAt(request, createdId, 'post');

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(toasts(page).filter({ hasText: signedOut })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/posts/${createdId}$`));
  await expect(editorKept(page)).toHaveCount(1);
  await expect(details(page).getByText('Draft', { exact: true })).toBeVisible();
  await expect(headerButton(page, 'Publish')).toBeVisible();
});

test('a save accepted and its publication refused: still a draft, the change saved, one toast', async ({ page, request }) => {
  await open(page, plans);
  await body(page).fill('Ready.');
  // Only the publication: the save's own refresh, before it, still has the session.
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=401`);

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(toasts(page).filter({ hasText: signedOut })).toBeVisible();
  await expect(toasts(page)).toHaveCount(1);
  await expect(details(page).getByText('Draft', { exact: true })).toBeVisible();
  await expect(note(page, 'Saved')).toBeVisible();
  expect((await storedPost(request, posts.plans.id)).body).toBe('Ready.');
});
