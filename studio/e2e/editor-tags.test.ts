import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { recordedRequests } from './requests.ts';
import { toastRegion } from './toast-locators.ts';

// The tag field (specs/studio-editor "Tags in the editor", add-studio-post-editor design.md
// §10), and the tag cases of saving moved here from 6.1-6.3. Plans has the tag Go.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const plans = `/posts/${posts.plans.id}`;

function details(page: Page) {
  return page.getByRole('complementary', { name: 'Post details' });
}

function tagInput(page: Page) {
  return details(page).getByRole('textbox', { name: 'Add a tag' });
}

function tagList(page: Page) {
  return details(page).getByRole('list', { name: 'Tags' }).getByRole('listitem');
}

async function open(page: Page, path = plans) {
  await page.goto(path);
  await editorHydrated(page);
}

async function add(page: Page, name: string, key: 'Enter' | ',' = 'Enter') {
  await tagInput(page).fill(name);
  await tagInput(page).press(key);
}

async function writesSince(request: APIRequestContext, since: number) {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.method !== 'GET' && recorded.path.startsWith('/actions/studio/'))
    .map(({ method, path, body }) => ({ method, path: path.slice('/actions'.length), body }));
}

function note(page: Page) {
  return page.locator('main header').getByRole('status').filter({ visible: true });
}

test('Enter and a comma add a tag with focus kept in the field, × removes one and focuses the next', async ({ page }) => {
  await open(page);

  await add(page, 'Rust');
  await add(page, 'Notes', ',');
  await expect(tagList(page)).toHaveText(['Go', 'Rust', 'Notes']);
  await expect(tagInput(page)).toHaveValue('');
  await expect(tagInput(page)).toBeFocused();

  await details(page).getByRole('button', { name: 'Remove tag Go' }).click();
  await expect(tagList(page)).toHaveText(['Rust', 'Notes']);
  await expect(details(page).getByRole('button', { name: 'Remove tag Rust' })).toBeFocused();
  await expect(note(page)).toHaveText('Unsaved changes');
});

test('a name with the slug of a listed tag isn’t added twice', async ({ page }) => {
  await open(page);

  await add(page, 'go');

  await expect(tagList(page)).toHaveText(['Go']);
  await expect(tagInput(page)).toHaveValue('');
});

test('a sixth tag is refused, with the reason, and the field is cleared', async ({ page }) => {
  await open(page);
  for (const name of ['A', 'B', 'C', 'D']) await add(page, name);

  await add(page, 'E');

  await expect(tagList(page)).toHaveCount(5);
  await expect(details(page).getByText('A post can have at most 5 tags.')).toBeVisible();
  await expect(tagInput(page)).toHaveValue('');
});

test('names the API would reject are refused, with the reason', async ({ page }) => {
  await open(page);

  await add(page, 'Київ');
  await expect(details(page).getByText('Use at least one letter a-z or digit.')).toBeVisible();
  await add(page, 'a'.repeat(51));
  await expect(details(page).getByText('Use at most 50 characters.')).toBeVisible();
  await add(page, 'go\u0000');
  await expect(details(page).getByText('Remove the NUL character (U+0000).')).toBeVisible();

  await expect(tagList(page)).toHaveText(['Go']);
});

test('Backspace in the empty field focuses the last remove button, and removes nothing', async ({ page }) => {
  await open(page);
  await add(page, 'Rust');

  await tagInput(page).press('Backspace');

  await expect(details(page).getByRole('button', { name: 'Remove tag Rust' })).toBeFocused();
  await expect(tagList(page)).toHaveText(['Go', 'Rust']);
});

test('only tags changed: Cmd+S sends one tags request and no change request', async ({ page, request }) => {
  await open(page);
  const since = (await recordedRequests(request)).length;

  await add(page, 'Rust');
  await tagInput(page).press('ControlOrMeta+s');

  await expect(note(page)).toHaveText('Saved');
  expect(await writesSince(request, since)).toEqual([{ method: 'PUT', path: `/studio/posts/${posts.plans.id}/tags`, body: { tags: ['Go', 'Rust'] } }]);
});

test('tags that fail to save stay unsaved while the body is saved, with a toast', async ({ page, request }) => {
  await open(page);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500&route=tags`);

  await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
  await add(page, 'Rust');
  await page.locator('main header').getByRole('button', { name: 'Save', exact: true }).click();

  await expect(toastRegion(page).getByText("Couldn't save the tags. Try again.")).toBeVisible();
  await expect(note(page)).toHaveText('Unsaved changes');
  await expect(tagList(page)).toHaveText(['Go', 'Rust']);
  // The body counts as saved: putting the tags back leaves nothing unsaved.
  await details(page).getByRole('button', { name: 'Remove tag Rust' }).click();
  await expect(note(page)).toHaveText('Saved');
});

test('a name another tag has in another form is shown on the tag field, not as a slug problem', async ({ page }) => {
  await open(page);

  await add(page, 'Foo');
  await page.locator('main header').getByRole('button', { name: 'Save', exact: true }).click();

  await expect(details(page).getByText('A tag with this name exists in another form. Use its exact name.')).toBeVisible();
  await expect(page.getByText('Another post uses this slug.')).toHaveCount(0);
  await expect(note(page)).toHaveText('Unsaved changes');
});

test('a new post’s tags that fail after it is created are named in a toast on its editor', async ({ page, request }) => {
  await open(page, '/posts/new');
  await request.post(`${fakeApi}/actions/__fail?id=00000000-0000-4000-8000-000000000101&mode=500&route=tags`);

  await page.getByRole('textbox', { name: 'Body' }).fill('Cold.');
  await add(page, 'Go');
  await add(page, 'Rust');
  await page.locator('main header').getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page).toHaveURL(/\/posts\/00000000-0000-4000-8000-000000000101$/);
  await expect(toastRegion(page).getByText('Saved the post, but not its tags: Go, Rust. Add them again.')).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('the Details sheet adds and removes tags', async ({ page }) => {
    await open(page);
    await page.locator('main header').getByRole('button', { name: 'Details' }).click();
    const sheet = page.getByRole('dialog', { name: 'Plans' });

    await sheet.getByRole('textbox', { name: 'Add a tag' }).fill('Rust');
    await sheet.getByRole('textbox', { name: 'Add a tag' }).press('Enter');
    await sheet.getByRole('button', { name: 'Remove tag Go' }).click();

    await expect(sheet.getByRole('list', { name: 'Tags' }).getByRole('listitem')).toHaveText(['Rust']);
    const remove = await sheet.getByRole('button', { name: 'Remove tag Rust' }).boundingBox();
    expect(remove!.width).toBeGreaterThanOrEqual(44);
    expect(remove!.height).toBeGreaterThanOrEqual(44);
  });

  // specs/studio-editor "Typed invalid name on a phone".
  test('a refused typed name opens the sheet at the tag field when Save is pressed', async ({ page, request }) => {
    await open(page);
    await page.locator('main header').getByRole('button', { name: 'Details' }).click();
    const sheet = page.getByRole('dialog', { name: 'Plans' });
    await sheet.getByRole('textbox', { name: 'Add a tag' }).fill('Київ');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    const since = (await recordedRequests(request)).length;

    await saveButton(page).click();

    await expect(sheet.getByRole('textbox', { name: 'Add a tag' })).toBeFocused();
    await expect(sheet.getByText('Use at least one letter a-z or digit.')).toBeVisible();
    expect(await writesSince(request, since)).toEqual([]);
  });
});

// Code review of add-studio-post-editor: removing a tag keeps keyboard focus in the field.
test('removing a tag focuses the next remove button, else the previous, else the input', async ({ page }) => {
  await open(page);
  await add(page, 'Rust');
  await add(page, 'Notes');

  await details(page).getByRole('button', { name: 'Remove tag Rust' }).focus();
  await page.keyboard.press('Enter');
  await expect(details(page).getByRole('button', { name: 'Remove tag Notes' })).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(details(page).getByRole('button', { name: 'Remove tag Go' })).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(tagList(page)).toHaveCount(0);
  await expect(tagInput(page)).toBeFocused();
});

// Second code review: a 50-character tag without spaces stays inside the details column and the sheet.
const longTag = 'a'.repeat(50);

test('a 50-character tag stays inside the details column', async ({ page }) => {
  await open(page);
  await add(page, longTag);

  const column = await details(page).boundingBox();
  const tag = await tagList(page).filter({ hasText: longTag }).boundingBox();
  expect(tag!.x + tag!.width).toBeLessThanOrEqual(column!.x + column!.width);
});

test.describe('a long tag on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('a 50-character tag in the sheet doesn’t make it scroll sideways', async ({ page }) => {
    await open(page);
    await page.locator('main header').getByRole('button', { name: 'Details' }).click();
    const sheet = page.getByRole('dialog', { name: 'Plans' });
    await sheet.getByRole('textbox', { name: 'Add a tag' }).fill(longTag);
    await sheet.getByRole('textbox', { name: 'Add a tag' }).press('Enter');

    await expect(sheet.getByRole('listitem').filter({ hasText: longTag })).toBeVisible();
    expect(await sheet.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  });
});

// Third code review: the API keeps tags as a set, so their order alone isn't a change.
test('removing and adding back a tag leaves the post saved', async ({ page }) => {
  await open(page);
  await add(page, 'Rust');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(note(page)).toHaveText('Saved');

  await details(page).getByRole('button', { name: 'Remove tag Go' }).click();
  await add(page, 'Go');

  await expect(note(page)).toHaveText('Saved');
});

// A name typed and not added with Enter or a comma is added by Save first (specs/studio-editor
// "A typed tag is added before saving", improve-studio-editor-usability design.md §3). The body
// changes too, so Save is enabled; a typed tag alone is 3.3's.
function saveButton(page: Page) {
  return page.locator('main header').getByRole('button', { name: 'Save', exact: true }).filter({ visible: true });
}

for (const how of ['the Save button', 'Cmd/Ctrl+S'] as const) {
  test(`a typed tag is saved by ${how}`, async ({ page, request }) => {
    await open(page);
    const since = (await recordedRequests(request)).length;
    await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
    await tagInput(page).fill('Rust');

    if (how === 'Cmd/Ctrl+S') await tagInput(page).press('ControlOrMeta+s');
    else await saveButton(page).click();

    await expect(note(page)).toHaveText('Saved');
    const tagWrites = (await writesSince(request, since)).filter((write) => write.path.endsWith('/tags'));
    expect(tagWrites.map((write) => write.body)).toEqual([{ tags: ['Go', 'Rust'] }]);
    await expect(tagList(page)).toHaveText(['Go', 'Rust']);
    await expect(tagInput(page)).toHaveValue('');
  });
}

for (const { name, typed } of [
  { name: 'a typed duplicate', typed: 'go' },
  { name: 'only spaces', typed: '   ' },
]) {
  test(`${name} in the tag field is dropped and the save goes on`, async ({ page, request }) => {
    await open(page);
    const since = (await recordedRequests(request)).length;
    await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
    await tagInput(page).fill(typed);

    await saveButton(page).click();

    await expect(note(page)).toHaveText('Saved');
    expect((await writesSince(request, since)).map((write) => `${write.method} ${write.path}`)).toEqual([`PATCH /studio/posts/${posts.plans.id}`]);
    await expect(tagList(page)).toHaveText(['Go']);
    await expect(tagInput(page)).toHaveValue('');
  });
}

test('a typed sixth tag stops the save, clears the field and says why', async ({ page, request }) => {
  await open(page);
  for (const tag of ['A', 'B', 'C', 'D']) await add(page, tag);
  await saveButton(page).click();
  await expect(note(page)).toHaveText('Saved');
  const since = (await recordedRequests(request)).length;
  await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
  await tagInput(page).fill('E');

  await saveButton(page).click();

  await expect(details(page).getByText('A post can have at most 5 tags.')).toBeVisible();
  await expect(tagInput(page)).toHaveValue('');
  await expect(note(page)).toHaveText('Unsaved changes');
  expect(await writesSince(request, since)).toEqual([]);
});

test('a typed name the API would reject stops the save, stays, and takes focus', async ({ page, request }) => {
  await open(page);
  const since = (await recordedRequests(request)).length;
  await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
  await tagInput(page).fill('Київ');
  await page.getByRole('textbox', { name: 'Body' }).focus();

  await saveButton(page).click();

  await expect(details(page).getByText('Use at least one letter a-z or digit.')).toBeVisible();
  await expect(tagInput(page)).toHaveValue('Київ');
  await expect(tagInput(page)).toBeFocused();
  expect(await writesSince(request, since)).toEqual([]);
});

// Code review: a typed duplicate alone leaves nothing to send, so Save makes no round trip.
test('Save with only a typed duplicate sends nothing and clears the field', async ({ page }) => {
  await open(page);
  const actions: string[] = [];
  page.on('request', (sent) => {
    if (sent.method() === 'POST' && sent.headers()['next-action'] !== undefined) actions.push(sent.url());
  });
  await tagInput(page).fill('go');

  await page.locator('main header').getByRole('button', { name: 'Save', exact: true }).click();

  await expect(tagInput(page)).toHaveValue('');
  await expect(note(page)).toHaveText('Saved');
  expect(actions).toEqual([]);
});
