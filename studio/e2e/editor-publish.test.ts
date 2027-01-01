import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { recordedRequests } from './requests.ts';
import { bearer } from './session.ts';
import { toastRegion } from './toast-locators.ts';

// Publish and Unpublish in the editor, and a published post's frozen slug (specs/studio-editor
// "Publish and unpublish from the editor", "A published post's slug is read-only"). Plans is a
// draft, Hello is published.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
// A test that holds the API's answers and fails before releasing them leaves nothing waiting.
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
});

const plans = `/posts/${posts.plans.id}`;
const hello = `/posts/${posts.hello.id}`;

async function open(page: Page, path: string) {
  await page.goto(path);
  await editorHydrated(page);
}

function header(page: Page) {
  return page.locator('main header');
}

function headerButton(page: Page, name: string) {
  return header(page).getByRole('button', { name, exact: true }).filter({ visible: true });
}

function details(page: Page) {
  return page.getByRole('complementary', { name: 'Post details' });
}

async function writesSince(request: APIRequestContext, since: number) {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.method !== 'GET' && recorded.path.startsWith('/actions/studio/'))
    .map(({ method, path }) => `${method} ${path.slice('/actions'.length)}`);
}

test('Publish asks first with Cancel focused, then publishes the draft', async ({ page, request }) => {
  await open(page, plans);
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Publish').click();
  const dialog = page.getByRole('alertdialog', { name: 'Publish "Plans"?' });
  await expect(dialog).toContainText('It will appear on the public site.');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  expect(await writesSince(request, since)).toEqual([]);
  await dialog.getByRole('button', { name: 'Publish', exact: true }).click();

  await expect(toastRegion(page).getByText('Published "Plans".')).toBeVisible();
  await expect(details(page).getByText('Published', { exact: true })).toBeVisible();
  await expect(headerButton(page, 'Unpublish')).toBeVisible();
  expect(await writesSince(request, since)).toEqual([`PUT /studio/posts/${posts.plans.id}/publication`]);
});

test('with unsaved changes the button reads Save and publish, and saves first', async ({ page, request }) => {
  await open(page, plans);
  const since = (await recordedRequests(request)).length;

  await page.getByRole('textbox', { name: 'Body' }).fill('Ready.');
  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(toastRegion(page).getByText('Published "Plans".')).toBeVisible();
  await expect(header(page).getByRole('status').filter({ visible: true })).toHaveText('Saved');
  expect(await writesSince(request, since)).toEqual([`PATCH /studio/posts/${posts.plans.id}`, `PUT /studio/posts/${posts.plans.id}/publication`]);
});

test('a save that fails before publishing publishes nothing', async ({ page, request }) => {
  await open(page, plans);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500&route=change`);
  const since = (await recordedRequests(request)).length;

  await page.getByRole('textbox', { name: 'Body' }).fill('Ready.');
  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(toastRegion(page).getByText("Not published: couldn't save the post. Try again.")).toBeVisible();
  await expect(details(page).getByText('Draft', { exact: true })).toBeVisible();
  // No field has a problem, so focus goes back to Publish.
  await expect(headerButton(page, 'Publish')).toBeFocused();
  expect(await writesSince(request, since)).toEqual([`PATCH /studio/posts/${posts.plans.id}`]);
});

// A save the API refuses after the dialog says what wasn't done (specs/studio-editor
// "A failed save before a publication says so", improve-studio-editor-usability design.md §4).
test('a taken slug after confirming publishes nothing, focuses the slug and says Not published', async ({ page, request }) => {
  await open(page, plans);
  const slug = details(page).getByRole('textbox', { name: 'Slug' });
  await slug.fill('hello');
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(toastRegion(page).getByText('Not published: fix the slug, then publish.')).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(slug).toBeFocused();
  await expect(details(page).getByText('Another post uses this slug.')).toBeVisible();
  await expect(details(page).getByText('Draft', { exact: true })).toBeVisible();
  expect(await writesSince(request, since)).toEqual([`PATCH /studio/posts/${posts.plans.id}`]);
});

test('a tag clash after confirming publishes nothing, focuses the tag field and says Not published', async ({ page, request }) => {
  await open(page, plans);
  const tagInput = details(page).getByRole('textbox', { name: 'Add a tag' });
  await tagInput.fill('Foo');
  await tagInput.press('Enter');
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(toastRegion(page).getByText('Not published: fix the tags, then publish.')).toBeVisible();
  await expect(tagInput).toBeFocused();
  await expect(details(page).getByText('A tag with this name exists in another form. Use its exact name.')).toBeVisible();
  await expect(header(page).getByRole('status').filter({ visible: true })).toHaveText('Unsaved changes');
  await expect(details(page).getByText('Draft', { exact: true })).toBeVisible();
  expect((await writesSince(request, since)).filter((write) => write.endsWith('/publication'))).toEqual([]);
});

test('tags that fail before unpublishing leave the post published and say Still published', async ({ page, request }) => {
  await open(page, hello);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500&route=tags`);
  const tagInput = details(page).getByRole('textbox', { name: 'Add a tag' });
  await tagInput.fill('Rust');
  await tagInput.press('Enter');
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Unpublish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and unpublish' }).click();

  await expect(toastRegion(page).getByText("Still published: couldn't save the tags. Try again.")).toBeVisible();
  await expect(details(page).getByText('Published', { exact: true })).toBeVisible();
  expect((await writesSince(request, since)).filter((write) => write.endsWith('/publication'))).toEqual([]);
});

test('Unpublish asks first; Cancel sends nothing and returns focus to Unpublish', async ({ page, request }) => {
  await open(page, hello);
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Unpublish').click();
  const dialog = page.getByRole('alertdialog', { name: 'Unpublish "Hello"?' });
  await expect(dialog).toContainText('It will leave the public site. You can publish it again later.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await expect(dialog).toBeHidden();
  await expect(headerButton(page, 'Unpublish')).toBeFocused();
  expect(await writesSince(request, since)).toEqual([]);
});

test('a published post’s slug is read-only and never sent; unpublished, it is editable again', async ({ page, request }) => {
  await open(page, hello);
  const since = (await recordedRequests(request)).length;
  const slug = details(page).getByRole('textbox', { name: 'Slug' });

  await expect(slug).toHaveAttribute('readonly', '');
  await expect(slug).toHaveValue('hello');
  await expect(details(page).getByText('Unpublish to change the slug.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Title' }).fill('Hello again');
  await headerButton(page, 'Save').click();
  await expect(header(page).getByRole('status').filter({ visible: true })).toHaveText('Saved');
  const bodies = (await recordedRequests(request)).slice(since).filter((recorded) => recorded.method === 'PATCH').map((recorded) => recorded.body);
  expect(bodies).toEqual([{ title: 'Hello again' }]);

  await headerButton(page, 'Unpublish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect(toastRegion(page).getByText('Unpublished "Hello again".')).toBeVisible();
  await expect(slug).not.toHaveAttribute('readonly');
  expect(await writesSince(request, since)).toContain(`DELETE /studio/posts/${posts.hello.id}/publication`);
});

test('a new post is created by Publish first', async ({ page, request }) => {
  await open(page, '/posts/new');
  const since = (await recordedRequests(request)).length;

  await page.getByRole('textbox', { name: 'Title' }).fill('Sea walk');
  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(page).toHaveURL(/\/posts\/00000000-0000-4000-8000-000000000101$/);
  await expect(details(page).getByText('Published', { exact: true })).toBeVisible();
  expect(await writesSince(request, since)).toEqual(['POST /studio/posts', 'PUT /studio/posts/00000000-0000-4000-8000-000000000101/publication']);
});

test('going Back after publishing in the editor shows the Drafts list without the post', async ({ page }) => {
  await page.goto('/?status=draft');
  await page.getByRole('link', { name: 'Plans', exact: true }).click();
  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(toastRegion(page).getByText('Published "Plans".')).toBeVisible();

  await page.goBack();

  await expect(page.getByRole('main').getByRole('table').getByRole('link', { name: 'Plans', exact: true })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: /^Drafts/ })).toContainText('1');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('Publish in the status row asks first and publishes', async ({ page, request }) => {
    await open(page, plans);
    const since = (await recordedRequests(request)).length;

    await headerButton(page, 'Publish').click();
    const dialog = page.getByRole('alertdialog', { name: 'Publish "Plans"?' });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Publish', exact: true }).click();

    await expect(header(page).getByText('Published', { exact: true }).filter({ visible: true })).toBeVisible();
    expect(await writesSince(request, since)).toEqual([`PUT /studio/posts/${posts.plans.id}/publication`]);
  });

  test('Escape in the dialog returns focus to the status row’s Unpublish', async ({ page }) => {
    await open(page, hello);

    await headerButton(page, 'Unpublish').click();
    await page.getByRole('alertdialog').press('Escape');

    await expect(headerButton(page, 'Unpublish')).toBeFocused();
  });
});

// Code review of add-studio-post-editor: Publish can't be asked again while it runs.
test('while publishing, Publish is unavailable', async ({ page, request }) => {
  await open(page, plans);
  await request.post(`${fakeApi}/actions/__hold`);

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog', { name: 'Publish "Plans"?' }).getByRole('button', { name: 'Publish', exact: true }).click();

  await expect(headerButton(page, 'Publish')).toBeDisabled();
  await request.post(`${fakeApi}/actions/__release`);
  await expect(headerButton(page, 'Unpublish')).toBeVisible();
});

// Second code review of add-studio-post-editor: editing while Publish runs can't leave a
// published post with an unsaved slug, which every later save would send and the API refuse.
test('a title typed while publishing leaves the slug alone, and the next save sends only the title', async ({ page, request }) => {
  await open(page, plans);
  const slug = details(page).getByRole('textbox', { name: 'Slug' });
  await expect(slug).toHaveValue('plans');
  await request.post(`${fakeApi}/actions/__hold`);

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog', { name: 'Publish "Plans"?' }).getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(headerButton(page, 'Publish')).toBeDisabled();
  await page.getByRole('textbox', { name: 'Title' }).fill('Plans for 2027');
  await expect(slug).toHaveValue('plans');
  await expect(slug).not.toBeEditable();

  await request.post(`${fakeApi}/actions/__release`);
  await expect(headerButton(page, 'Unpublish')).toBeVisible();
  const since = (await recordedRequests(request)).length;
  await headerButton(page, 'Save').click();

  await expect(header(page).getByText('Saved', { exact: true }).filter({ visible: true })).toBeVisible();
  const writes = (await recordedRequests(request)).slice(since).filter((r) => r.method === 'PATCH');
  expect(writes.map((r) => r.body)).toEqual([{ title: 'Plans for 2027' }]);
});

// Second code review: Publish on a new post publishes nothing when its tags failed to save.
test('a new post whose tags fail on Publish is saved but not published', async ({ page, request }) => {
  await open(page, '/posts/new');
  await request.post(`${fakeApi}/actions/__fail?id=00000000-0000-4000-8000-000000000101&mode=500&route=tags`);
  await page.getByRole('textbox', { name: 'Body' }).fill('Cold.');
  const tagInput = details(page).getByRole('textbox', { name: 'Add a tag' });
  await tagInput.fill('Go');
  await tagInput.press('Enter');
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(page).toHaveURL(/\/posts\/00000000-0000-4000-8000-000000000101$/);
  await expect(headerButton(page, 'Publish')).toBeVisible();
  await expect(toastRegion(page).getByText('Saved as a draft, not published: its tags didn’t save (Go). Add them again, then publish.')).toBeVisible();
  expect((await writesSince(request, since)).filter((write) => write.endsWith('/publication'))).toEqual([]);
});

// Third code review of add-studio-post-editor: the slug stays put from the moment Save and
// publish is confirmed, through the save before the publication, not only during it.
test('a title typed during the save before publishing leaves the slug alone', async ({ page, request }) => {
  await open(page, plans);
  const slug = details(page).getByRole('textbox', { name: 'Slug' });
  await page.getByRole('textbox', { name: 'Body' }).fill('Ideas for 2027, and more.');
  await request.post(`${fakeApi}/actions/__hold`);

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog', { name: 'Publish "Plans"?' }).getByRole('button', { name: 'Save and publish' }).click();
  await expect(header(page).getByRole('button', { name: 'Saving…' }).filter({ visible: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Title' }).fill('Plans for 2027');
  await expect(slug).toHaveValue('plans');

  await request.post(`${fakeApi}/actions/__release`);
  await expect(headerButton(page, 'Unpublish')).toBeVisible();
  await expect(slug).toHaveValue('plans');
  const since = (await recordedRequests(request)).length;
  await headerButton(page, 'Save').click();
  await expect(header(page).getByText('Saved', { exact: true }).filter({ visible: true })).toBeVisible();
  const patches = (await recordedRequests(request)).slice(since).filter((r) => r.method === 'PATCH');
  expect(patches.map((r) => r.body)).toEqual([{ title: 'Plans for 2027' }]);
});

// Third code review: a post deleted meanwhile says so in the editor, which stays open.
test('Publish and Unpublish of a post deleted meanwhile say so and keep the editor', async ({ page, request }) => {
  for (const [path, id, action, name] of [
    [plans, posts.plans.id, 'Publish', 'Plans'],
    [`/posts/${posts.hello.id}`, posts.hello.id, 'Unpublish', 'Hello'],
  ] as const) {
    await open(page, path);
    await request.post(`${fakeApi}/actions/__fail?id=${id}&mode=404`);

    await headerButton(page, action).click();
    await page.getByRole('alertdialog', { name: `${action} "${name}"?` }).getByRole('button', { name: action, exact: true }).click();

    await expect(toastRegion(page).getByText('This post no longer exists.')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(name);
  }
});

// Third code review: Cmd/Ctrl+S does nothing while a dialog is open, so it can't start a save
// that the dialog's Save and publish then finds running.
test('Cmd/Ctrl+S in the publish dialog doesn’t stop Save and publish', async ({ page, request }) => {
  await open(page, plans);
  await page.getByRole('textbox', { name: 'Body' }).fill('Ideas for 2027, and more.');
  await request.post(`${fakeApi}/actions/__hold`);

  await headerButton(page, 'Publish').click();
  const dialog = page.getByRole('alertdialog', { name: 'Publish "Plans"?' });
  await page.keyboard.press('ControlOrMeta+s');
  await dialog.getByRole('button', { name: 'Save and publish' }).click();

  await request.post(`${fakeApi}/actions/__release`);
  await expect(headerButton(page, 'Unpublish')).toBeVisible();
});

test.describe('a 200-character title on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('wraps in the Details sheet and in the dialogs, with nothing scrolling sideways', async ({ page }) => {
    await open(page, plans);
    const long = 'a'.repeat(200);
    await page.getByRole('textbox', { name: 'Title' }).fill(long);
    // The sheet is named by the saved title: save it, then make one more change for the leave dialog.
    await headerButton(page, 'Save').click();
    await expect(header(page).getByText('Saved', { exact: true }).filter({ visible: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
    const fits = (locator: ReturnType<Page['getByRole']>) => locator.evaluate((element) => element.scrollWidth <= element.clientWidth);

    await headerButton(page, 'Details').click();
    const sheet = page.getByRole('dialog', { name: long });
    expect(await fits(sheet)).toBe(true);
    await page.keyboard.press('Escape');
    await headerButton(page, 'Publish').click();
    const publish = page.getByRole('alertdialog');
    await expect(publish).toBeVisible();
    expect(await fits(publish)).toBe(true);
    await publish.getByRole('button', { name: 'Cancel' }).click();

    await header(page).getByRole('link', { name: 'Posts' }).click();
    const leave = page.getByRole('alertdialog', { name: 'Leave without saving?' });
    await expect(leave).toBeVisible();
    expect(await fits(leave)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  });
});

// Publish and Unpublish check the fields, a typed tag included, before their dialog opens
// (specs/studio-editor "Publish checks the fields before its dialog", improve-studio-editor-usability design.md §3).
test.describe('checked before the dialog', () => {
  function tagInput(page: Page) {
    return details(page).getByRole('textbox', { name: 'Add a tag' });
  }

  test('an invalid slug opens no dialog, takes focus and sends nothing', async ({ page, request }) => {
    await open(page, plans);
    const since = (await recordedRequests(request)).length;
    const slug = details(page).getByRole('textbox', { name: 'Slug' });
    await slug.fill('My Slug!!');

    await headerButton(page, 'Publish').click();

    await expect(slug).toBeFocused();
    await expect(details(page).getByText('Use lowercase letters a-z, digits and single hyphens.')).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(await writesSince(request, since)).toEqual([]);
  });

  test('a typed tag is added before the dialog, which then reads Save and publish and saves it', async ({ page, request }) => {
    await open(page, plans);
    const since = (await recordedRequests(request)).length;
    await tagInput(page).fill('Rust');

    await headerButton(page, 'Publish').click();
    const dialog = page.getByRole('alertdialog', { name: 'Publish "Plans"?' });
    await expect(dialog.getByRole('button', { name: 'Save and publish' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Save and publish' }).click();

    await expect(toastRegion(page).getByText('Published "Plans".')).toBeVisible();
    await expect(details(page).getByRole('list', { name: 'Tags' }).getByRole('listitem')).toHaveText(['Go', 'Rust']);
    await expect(tagInput(page)).toHaveValue('');
    const tagWrites = (await recordedRequests(request)).slice(since).filter((recorded) => recorded.path.endsWith('/tags'));
    expect(tagWrites.map((recorded) => recorded.body)).toEqual([{ tags: ['Go', 'Rust'] }]);
  });

  for (const [action, path] of [['Publish', plans], ['Unpublish', hello]] as const) {
    test(`a refused typed tag opens no ${action} dialog and focuses the tag field`, async ({ page, request }) => {
      await open(page, path);
      const since = (await recordedRequests(request)).length;
      await tagInput(page).fill('Київ');
      await page.getByRole('textbox', { name: 'Body' }).focus();

      await headerButton(page, action).click();

      await expect(tagInput(page)).toBeFocused();
      await expect(details(page).getByText('Use at least one letter a-z or digit.')).toBeVisible();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      expect(await writesSince(request, since)).toEqual([]);
    });
  }

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 375, height: 760 } });

    test('an invalid slug opens the Details sheet at the slug instead of the dialog', async ({ page }) => {
      await open(page, plans);
      await headerButton(page, 'Details').click();
      const sheet = page.getByRole('dialog', { name: 'Plans' });
      await sheet.getByRole('textbox', { name: 'Slug' }).fill('My Slug!!');
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      await headerButton(page, 'Publish').click();

      await expect(sheet.getByRole('textbox', { name: 'Slug' })).toBeFocused();
      await expect(sheet.getByText('Use lowercase letters a-z, digits and single hyphens.')).toBeVisible();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    });
  });
});

// The dialog keeps reading the action it was opened for until it is gone (specs/studio-editor
// "Wording while the dialog closes", improve-studio-editor-usability design.md §12).
test('an Unpublish dialog reads Unpublish until it is gone', async ({ page }) => {
  await open(page, hello);
  await headerButton(page, 'Unpublish').click();
  const dialog = page.getByRole('alertdialog', { name: 'Unpublish "Hello"?' });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    const records: { title: string; confirm: string }[] = [];
    (window as unknown as { dialogRecords: typeof records }).dialogRecords = records;
    const record = () => {
      const open = document.querySelector('[role="alertdialog"]');
      if (open === null) return;
      const buttons = [...open.querySelectorAll('button')];
      records.push({ title: open.querySelector('h2')?.textContent ?? '', confirm: buttons.at(-1)?.textContent ?? '' });
    };
    new MutationObserver(record).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  });

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  const records = await page.evaluate(() => (window as unknown as { dialogRecords: { title: string; confirm: string }[] }).dialogRecords);
  expect(records.length).toBeGreaterThan(0);
  for (const { title, confirm } of records) {
    expect(title).toBe('Unpublish "Hello"?');
    expect(confirm).toBe('Unpublish');
  }
});

// After a publication change the dates are the API's, not the browser's clock (specs/studio-editor
// "Dates after a publication change come from the API", improve-studio-editor-usability design.md §8).
// The browser's clock is set to 2030, far from the fake API's real clock.
test.describe('dates after a publication change', () => {
  const browserNow = new Date('2030-06-01T10:00:00Z');

  async function apiPost(request: APIRequestContext, id: string) {
    return (await (await request.get(`${fakeApi}/actions/studio/posts/${id}`, { headers: bearer })).json()) as { publishedAt: string | null; updatedAt: string };
  }

  function updated(page: Page) {
    return details(page).locator('time');
  }

  test('Publish shows the API’s publication and update times', async ({ page, request }) => {
    await page.clock.install({ time: browserNow });
    await open(page, plans);

    await headerButton(page, 'Publish').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(toastRegion(page).getByText('Published "Plans".')).toBeVisible();

    const stored = await apiPost(request, posts.plans.id);
    await expect(updated(page)).toHaveAttribute('datetime', stored.updatedAt);
    const line = details(page).getByText(/^Published \d/);
    await expect(line).toContainText(String(new Date(stored.publishedAt!).getUTCFullYear()));
    await expect(line).not.toContainText('2030');
  });

  test('Unpublish shows the API’s update time', async ({ page, request }) => {
    await page.clock.install({ time: browserNow });
    await open(page, hello);

    await headerButton(page, 'Unpublish').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish', exact: true }).click();
    await expect(toastRegion(page).getByText('Unpublished "Hello".')).toBeVisible();

    await expect(details(page).getByText('Draft', { exact: true })).toBeVisible();
    await expect(updated(page)).toHaveAttribute('datetime', (await apiPost(request, posts.hello.id)).updatedAt);
  });

  test('a read that fails after Unpublish still counts it done, keeping the dates', async ({ page, request }) => {
    await open(page, hello);
    const before = await updated(page).getAttribute('datetime');
    // Only the action's read fails: the page's own read when it is refreshed works.
    await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500&route=get&once=1`);

    await headerButton(page, 'Unpublish').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish', exact: true }).click();

    await expect(toastRegion(page).getByText(`Unpublished "Hello", but its details couldn't be refreshed. Reload to update them.`)).toBeVisible();
    await expect(toastRegion(page).getByText(/Couldn't unpublish/)).toHaveCount(0);
    await expect(details(page).getByText('Draft', { exact: true })).toBeVisible();
    await expect(updated(page)).toHaveAttribute('datetime', before!);
    await expect(details(page).getByRole('textbox', { name: 'Slug' })).toBeEditable();
  });

  test('an unreadable answer to Publish still counts it done, keeping the dates', async ({ page, request }) => {
    await open(page, plans);
    const before = await updated(page).getAttribute('datetime');
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=bad-body`);

    await headerButton(page, 'Publish').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();

    await expect(toastRegion(page).getByText(`Published "Plans", but its details couldn't be refreshed. Reload to update them.`)).toBeVisible();
    await expect(details(page).getByText('Published', { exact: true })).toBeVisible();
    await expect(updated(page)).toHaveAttribute('datetime', before!);
  });
});

// Code review of improve-studio-editor-usability.
test.describe('code review fixes', () => {
  test('reads that keep failing after Unpublish keep the editor, with the refresh toast', async ({ page, request }) => {
    await open(page, hello);
    await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500&route=get`);

    await headerButton(page, 'Unpublish').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish', exact: true }).click();

    await expect(toastRegion(page).getByText(`Unpublished "Hello", but its details couldn't be refreshed. Reload to update them.`)).toBeVisible();
    await expect(details(page).getByText('Draft', { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Hello');
  });

  // A slow close makes the moment the dialog closes long enough to act in.
  async function slowClose(page: Page) {
    await page.addStyleTag({ content: '[role="alertdialog"], [role="alertdialog"] * { transition-duration: 1500ms !important; }' });
  }

  test('Save and publish keeps its label while the dialog closes, though the save ends', async ({ page }) => {
    await open(page, plans);
    await slowClose(page);
    await page.getByRole('textbox', { name: 'Body' }).fill('Ready.');
    await headerButton(page, 'Publish').click();
    const dialog = page.getByRole('alertdialog', { name: 'Publish "Plans"?' });
    await expect(dialog).toBeVisible();
    await page.evaluate(() => {
      const labels: string[] = [];
      (window as unknown as { confirmLabels: string[] }).confirmLabels = labels;
      new MutationObserver(() => {
        const open = document.querySelector('[role="alertdialog"]');
        if (open !== null) labels.push([...open.querySelectorAll('button')].at(-1)?.textContent ?? '');
      }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    });

    await dialog.getByRole('button', { name: 'Save and publish' }).click();
    await expect(header(page).getByRole('status').filter({ visible: true })).toHaveText('Saved');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    const labels = await page.evaluate(() => (window as unknown as { confirmLabels: string[] }).confirmLabels);
    expect(labels.length).toBeGreaterThan(0);
    expect(new Set(labels)).toEqual(new Set(['Save and publish']));
  });

  test('a second Confirm while the dialog closes sends one publication', async ({ page, request }) => {
    await open(page, plans);
    await slowClose(page);
    const since = (await recordedRequests(request)).length;
    await headerButton(page, 'Publish').click();
    const confirm = page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true });

    await confirm.click();
    // The closing dialog no longer takes pointer input from Playwright's actionability checks; a DOM click still reaches the handler.
    await confirm.dispatchEvent('click');

    await expect(toastRegion(page).getByText('Published "Plans".')).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect((await writesSince(request, since)).filter((write) => write.endsWith('/publication'))).toEqual([`PUT /studio/posts/${posts.plans.id}/publication`]);
  });

  // CI, 2027-01-01: the publication can end before the dialog has closed, and a click then
  // found no publication running and started a second one.
  test('a second Confirm after the publication ended, while the dialog still closes, sends nothing', async ({ page, request }) => {
    await open(page, plans);
    // Long enough that the publication always ends first.
    await page.addStyleTag({ content: '[role="alertdialog"], [role="alertdialog"] * { transition-duration: 5000ms !important; }' });
    const since = (await recordedRequests(request)).length;
    await headerButton(page, 'Publish').click();
    const confirm = page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true });

    await confirm.click();
    await expect(toastRegion(page).getByText('Published "Plans".')).toBeVisible();
    await expect(confirm).toHaveCount(1);
    await confirm.dispatchEvent('click');

    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect((await writesSince(request, since)).filter((write) => write.endsWith('/publication'))).toEqual([`PUT /studio/posts/${posts.plans.id}/publication`]);
  });
});

// specs/studio-editor "Post gone before publishing": a post deleted meanwhile keeps its own message.
test('a post gone before publishing says so, with no Not published toast', async ({ page, request }) => {
  await open(page, plans);
  await page.getByRole('textbox', { name: 'Body' }).fill('Ready.');
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=404&route=change`);
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();

  await expect(toastRegion(page).getByText('This post no longer exists.')).toBeVisible();
  await expect(toastRegion(page).getByText(/^Not published/)).toHaveCount(0);
  expect((await writesSince(request, since)).filter((write) => write.endsWith('/publication'))).toEqual([]);
});

// specs/studio-editor "A typed tag stays added after Cancel".
test('a typed tag added by Publish stays added after Cancel, and nothing is sent', async ({ page, request }) => {
  await open(page, plans);
  const tagInput = details(page).getByRole('textbox', { name: 'Add a tag' });
  await tagInput.fill('Rust');
  const since = (await recordedRequests(request)).length;

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();

  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(details(page).getByRole('list', { name: 'Tags' }).getByRole('listitem')).toHaveText(['Go', 'Rust']);
  await expect(tagInput).toHaveValue('');
  await expect(header(page).getByRole('status').filter({ visible: true })).toHaveText('Unsaved changes');
  expect(await writesSince(request, since)).toEqual([]);
});

// Code review: Save and Cmd/Ctrl+S stay unavailable while a publication request runs, even with
// edits made meanwhile (specs/studio-editor "Busy while publishing").
test('edits made during a publication can’t be saved until it ends', async ({ page, request }) => {
  await open(page, plans);
  await request.post(`${fakeApi}/actions/__hold`);
  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(async () => (await recordedRequests(request)).filter((recorded) => recorded.method === 'PUT' && recorded.path.endsWith('/publication')).length).toBeGreaterThan(0);
  const since = (await recordedRequests(request)).length;

  await page.getByRole('textbox', { name: 'Body' }).fill('Typed while publishing.');
  await expect(headerButton(page, 'Save')).toBeDisabled();
  await page.getByRole('textbox', { name: 'Body' }).press('ControlOrMeta+s');
  await request.post(`${fakeApi}/actions/__release`);

  await expect(headerButton(page, 'Unpublish')).toBeEnabled();
  expect((await writesSince(request, since)).filter((write) => write.startsWith('PATCH'))).toEqual([]);
  await expect(headerButton(page, 'Save')).toBeEnabled();
});
