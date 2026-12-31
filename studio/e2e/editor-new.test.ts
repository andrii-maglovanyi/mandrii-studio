import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { secretDetail } from './fixtures.ts';
import { recordedRequests } from './requests.ts';
import { toastRegion } from './toast-locators.ts';

// The first save of a new post (specs/studio-editor "A new post is stored on its first
// save", "An empty title means no title", add-studio-post-editor design.md §2).
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
// A test that holds the API's answers and fails before releasing them leaves nothing waiting.
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
});

const newPostId = /\/posts\/00000000-0000-4000-8000-0000000001\d\d$/;

async function writesSince(request: APIRequestContext, since: number) {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.path.startsWith('/actions/studio/') && recorded.method !== 'GET')
    .map(({ method, path, body }) => ({ method, path: path.slice('/actions'.length), body }));
}

function header(page: Page) {
  return page.locator('main header');
}

function button(page: Page, name: 'Save' | 'Publish') {
  return header(page).getByRole('button', { name, exact: true }).filter({ visible: true });
}

test('the first save creates a draft with title and body, then the address is the post’s', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'New post' }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/posts\/new$/);
  const since = (await recordedRequests(request)).length;

  await page.getByRole('textbox', { name: 'Title' }).fill('Sea walk');
  await page.getByRole('textbox', { name: 'Body' }).fill('Cold and bright.');
  await button(page, 'Save').click();

  await expect(page).toHaveURL(newPostId);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit post');
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Sea walk');
  await expect(page.getByRole('complementary', { name: 'Post details' }).getByText('Draft', { exact: true })).toBeVisible();
  expect(await writesSince(request, since)).toEqual([{ method: 'POST', path: '/studio/posts', body: { title: 'Sea walk', body: 'Cold and bright.' } }]);

  // /posts/new was replaced, so Back goes to the list, where the new post now shows.
  await page.goBack();
  await expect(page).toHaveURL(`${servers.actions}/`);
  await expect(page.getByRole('main').getByRole('table').getByRole('link', { name: 'Sea walk', exact: true })).toBeVisible();
});

test('a new post with only a body sends no title', async ({ page, request }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  const since = (await recordedRequests(request)).length;

  await page.getByRole('textbox', { name: 'Body' }).fill('Cold and bright.');
  await page.getByRole('textbox', { name: 'Body' }).press('ControlOrMeta+s');

  await expect(page).toHaveURL(newPostId);
  expect((await writesSince(request, since)).map((write) => write.body)).toEqual([{ body: 'Cold and bright.' }]);
});

test('nothing typed: Save and Publish are off and Cmd+S sends nothing', async ({ page, request }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  const since = (await recordedRequests(request)).length;

  await expect(button(page, 'Save')).toBeDisabled();
  await expect(button(page, 'Publish')).toBeDisabled();
  await page.getByRole('textbox', { name: 'Body' }).press('ControlOrMeta+s');

  await expect(page).toHaveURL(/\/posts\/new$/);
  expect(await writesSince(request, since)).toEqual([]);
});

test('leaving an empty new post creates nothing', async ({ page, request }) => {
  await page.goto('/posts/new');
  const since = (await recordedRequests(request)).length;

  await header(page).getByRole('link', { name: 'Posts' }).click();

  await expect(page).toHaveURL(`${servers.actions}/`);
  expect(await writesSince(request, since)).toEqual([]);
});

test('the fields are read-only while the post is created', async ({ page, request }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  await request.post(`${fakeApi}/actions/__hold`);

  await page.getByRole('textbox', { name: 'Body' }).fill('Slow.');
  await button(page, 'Save').click();

  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveAttribute('readonly', '');
  await expect(page.getByRole('textbox', { name: 'Body' })).toHaveAttribute('readonly', '');
  await request.post(`${fakeApi}/actions/__release`);
  await expect(page).toHaveURL(newPostId);
});

test('a failed first save stays on /posts/new with every value, and says so', async ({ page, request }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  await request.post(`${fakeApi}/actions/__fail?id=new&mode=500&route=create`);

  await page.getByRole('textbox', { name: 'Title' }).fill('Sea walk');
  await page.getByRole('textbox', { name: 'Body' }).fill('Cold and bright.');
  await button(page, 'Save').click();

  await expect(toastRegion(page).getByText("Couldn't save the post. Try again.")).toBeVisible();
  await expect(page).toHaveURL(/\/posts\/new$/);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Sea walk');
  await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue('Cold and bright.');
  await expect(page.getByRole('textbox', { name: 'Body' })).not.toHaveAttribute('readonly');
  await expect(page.locator('body')).not.toContainText(secretDetail);
});

test('a problem in a new post’s field is shown and nothing is sent', async ({ page, request }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  const since = (await recordedRequests(request)).length;

  await page.getByRole('textbox', { name: 'Title' }).fill('   ');
  await button(page, 'Save').click();

  await expect(page.getByText('Add a visible character, or leave the title empty.')).toBeVisible();
  expect(await writesSince(request, since)).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('Save in the header creates the post', async ({ page, request }) => {
    await page.goto('/posts/new');
    await editorHydrated(page);
    const since = (await recordedRequests(request)).length;

    await page.getByRole('textbox', { name: 'Body' }).fill('From the phone.');
    await button(page, 'Save').click();

    await expect(page).toHaveURL(newPostId);
    expect((await writesSince(request, since)).map((write) => write.body)).toEqual([{ body: 'From the phone.' }]);
  });
});

// Code review of add-studio-post-editor: while the first save runs, nothing can be edited,
// because the new post's editor replaces this one with what was sent.
test('while a new post is created, the slug, the tags and the toolbar change nothing', async ({ page, request }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  const details = page.getByRole('complementary', { name: 'Post details' });
  await page.getByRole('textbox', { name: 'Title' }).fill('Sea walk');
  await page.getByRole('textbox', { name: 'Body' }).fill('Cold.');
  await request.post(`${fakeApi}/actions/__hold`);

  await button(page, 'Save').click();
  await expect(header(page).getByRole('button', { name: 'Saving…' }).filter({ visible: true })).toBeVisible();

  await expect(details.getByRole('textbox', { name: 'Slug' })).not.toBeEditable();
  await expect(details.getByRole('textbox', { name: 'Add a tag' })).not.toBeEditable();
  await page.getByRole('textbox', { name: 'Body' }).selectText();
  await page.getByRole('toolbar', { name: 'Formatting' }).filter({ visible: true }).getByRole('button', { name: 'Bold' }).click();
  await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue('Cold.');
});

// Second code review: nothing can be added while the first save runs. A name typed before it is
// added by the save itself (improve-studio-editor-usability design.md §3), once.
test('a tag typed before a new post is created is added once, and Enter during the save adds nothing', async ({ page, request }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  const tagInput = page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Add a tag' });
  const tagList = page.getByRole('complementary', { name: 'Post details' }).getByRole('list', { name: 'Tags' }).getByRole('listitem');
  await page.getByRole('textbox', { name: 'Body' }).fill('Cold.');
  await tagInput.fill('Rust');
  const since = (await recordedRequests(request)).length;
  await request.post(`${fakeApi}/actions/__hold`);

  await button(page, 'Save').click();
  await expect(header(page).getByRole('button', { name: 'Saving…' }).filter({ visible: true })).toBeVisible();
  await expect(tagList).toHaveText(['Rust']);
  await expect(tagInput).toHaveValue('');
  await tagInput.press('Enter');
  await expect(tagList).toHaveText(['Rust']);

  await request.post(`${fakeApi}/actions/__release`);
  await expect(page).toHaveURL(/\/posts\/00000000-0000-4000-8000-000000000101$/);
  const tagWrites = (await recordedRequests(request)).slice(since).filter((recorded) => recorded.method === 'PUT' && recorded.path === '/actions/studio/posts/00000000-0000-4000-8000-000000000101/tags');
  expect(tagWrites.map((recorded) => recorded.body)).toEqual([{ tags: ['Rust'] }]);
});

// Third code review: the owner can't leave while the first save runs, so its address change
// can't pull them back, and Back still goes to where they were before /posts/new.
test('Posts does nothing while a new post is created; Back afterwards goes to the list', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'New post' }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/posts\/new$/);
  await page.getByRole('textbox', { name: 'Title' }).fill('Sea walk');
  await request.post(`${fakeApi}/actions/__hold`);

  await button(page, 'Save').click();
  await expect(header(page).getByRole('button', { name: 'Saving…' }).filter({ visible: true })).toBeVisible();
  await header(page).getByRole('link', { name: 'Posts' }).click();
  // A swallowed click sends no event to wait for, so this is the one bounded wait: a link the
  // guard let through would have left /posts/new by then (code review of speed-up-test-runs).
  // eslint-disable-next-line sonarjs/no-fixed-wait-in-tests -- proving that nothing happens needs a time window.
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/posts\/new$/);

  await request.post(`${fakeApi}/actions/__release`);
  await expect(page).toHaveURL(newPostId);
  await page.goBack();
  await expect(page).toHaveURL(`${servers.actions}/`);
});

// Third code review: the first save keeps the cursor and the scroll position, so typing goes on.
test('the first save from the middle of a long body keeps the cursor and the scroll position', async ({ page }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  const body = page.getByRole('textbox', { name: 'Body' });
  await body.fill(Array.from({ length: 200 }, (_, i) => `line ${String(i)}`).join('\n'));
  const offset = await body.evaluate((field: HTMLTextAreaElement) => {
    const at = field.value.indexOf('line 120');
    field.focus();
    field.setSelectionRange(at, at);
    return at;
  });
  const scrolled = await page.evaluate(() => {
    window.scrollTo(0, 2500);
    return window.scrollY;
  });
  expect(scrolled).toBe(2500);

  await page.keyboard.press('ControlOrMeta+s');
  await expect(page).toHaveURL(newPostId);
  await expect(body).toBeFocused();
  // Before typing: typing scrolls the caret into view by itself.
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrolled)).toBeLessThan(100);
  await page.keyboard.type('X');

  await expect.poll(() => body.inputValue()).toContain('Xline 120');
  expect((await body.inputValue()).indexOf('Xline 120')).toBe(offset);
});

// A new post with only a typed tag can be saved (specs/studio-editor "Typed tag on a new post").
test('a new post with only a typed tag can be saved, with the tag', async ({ page, request }) => {
  await page.goto('/posts/new');
  await editorHydrated(page);
  await page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Add a tag' }).fill('Rust');
  const since = (await recordedRequests(request)).length;

  await expect(button(page, 'Save')).toBeEnabled();
  await button(page, 'Save').click();

  await expect(page).toHaveURL(/\/posts\/00000000-0000-4000-8000-000000000101$/);
  const tagWrites = (await recordedRequests(request)).slice(since).filter((recorded) => recorded.method === 'PUT' && recorded.path === '/actions/studio/posts/00000000-0000-4000-8000-000000000101/tags');
  expect(tagWrites.map((recorded) => recorded.body)).toEqual([{ tags: ['Rust'] }]);
});
