import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { posts } from './fixtures.ts';
import { recordedRequests } from './requests.ts';

// Saving an existing post (specs/studio-editor "Save sends only what changed", "An empty
// title means no title", specs/studio-site "The list is always current",
// add-studio-post-editor design.md §1, §3). The actions API starts as Plans (draft, body
// "Ideas for 2027", tag Go), Hello (published) and the untitled draft from 27 December 2026
// (slug sea-walk, which doesn't follow a title).
test.use({ baseURL: servers.actions });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const plans = `/posts/${posts.plans.id}`;

/** The method, path and body of each write the actions API received after the first `since` requests. */
async function writesSince(request: APIRequestContext, since: number) {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.path.startsWith('/actions/studio/') && recorded.method !== 'GET')
    .map(({ method, path, body }) => ({ method, path: path.slice('/actions'.length), body }));
}

function header(page: Page) {
  return page.locator('main header');
}

function saveButton(page: Page) {
  return header(page).getByRole('button', { name: /^(Save|Saving…)$/ }).filter({ visible: true });
}

/** The save note: text in the header outside its buttons, where Save also reads "Saving…". */
function note(page: Page, text: string) {
  return header(page).locator('span').filter({ hasText: new RegExp(`^${text}$`) }).filter({ visible: true });
}

async function open(page: Page, request: APIRequestContext, path = plans) {
  await page.goto(path);
  await expect(page.getByRole('textbox', { name: 'Body' })).toBeVisible();
  return (await recordedRequests(request)).length;
}

test('a changed body sends one change with only the body, and the editor reads Saved', async ({ page, request }) => {
  const since = await open(page, request);

  await page.getByRole('textbox', { name: 'Body' }).fill('Ideas for 2027, and a trip.');
  await expect(note(page, 'Unsaved changes')).toBeVisible();
  await saveButton(page).click();

  await expect(note(page, 'Saved')).toBeVisible();
  expect(await writesSince(request, since)).toEqual([
    { method: 'PATCH', path: `/studio/posts/${posts.plans.id}`, body: { body: 'Ideas for 2027, and a trip.' } },
  ]);
  await expect(saveButton(page)).toBeDisabled();
});

test('Cmd+S and Ctrl+S save from the body, without the browser’s save dialog', async ({ page, request }) => {
  const since = await open(page, request);
  const body = page.getByRole('textbox', { name: 'Body' });

  await body.fill('First.');
  const meta = await body.evaluate((el) => {
    const event = new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(meta).toBe(true);
  await expect(note(page, 'Saved')).toBeVisible();

  await body.fill('Second.');
  await body.press('Control+s');
  await expect(note(page, 'Saved')).toBeVisible();

  expect((await writesSince(request, since)).map((write) => write.body)).toEqual([{ body: 'First.' }, { body: 'Second.' }]);
});

test('clearing the title sends title null', async ({ page, request }) => {
  const since = await open(page, request);

  await page.getByRole('textbox', { name: 'Title' }).fill('');
  await saveButton(page).click();

  await expect(note(page, 'Saved')).toBeVisible();
  expect((await writesSince(request, since)).map((write) => write.body)).toEqual([{ title: null }]);
});

test('a title for an untitled post with its own slug sends only the title', async ({ page, request }) => {
  const since = await open(page, request, `/posts/${posts.untitledDraft.id}`);

  await page.getByRole('textbox', { name: 'Title' }).fill('Sea walk');
  await saveButton(page).click();

  await expect(note(page, 'Saved')).toBeVisible();
  expect((await writesSince(request, since)).map((write) => write.body)).toEqual([{ title: 'Sea walk' }]);
});

test('nothing changed: Save is off, the editor reads Saved, and Cmd+S sends nothing', async ({ page, request }) => {
  const since = await open(page, request);
  const title = page.getByRole('textbox', { name: 'Title' });

  await expect(note(page, 'Saved')).toBeVisible();
  await expect(saveButton(page)).toBeDisabled();
  await title.press('End');
  await title.press('x');
  await expect(note(page, 'Unsaved changes')).toBeVisible();
  await title.press('Backspace');
  await expect(note(page, 'Saved')).toBeVisible();
  await expect(saveButton(page)).toBeDisabled();
  await title.press('ControlOrMeta+s');

  expect(await writesSince(request, since)).toEqual([]);
});

test('while saving, Save reads Saving…, is off, and a second Cmd+S sends nothing', async ({ page, request }) => {
  const since = await open(page, request);
  const body = page.getByRole('textbox', { name: 'Body' });
  await request.post(`${fakeApi}/actions/__delay?ms=600`);

  await body.fill('Slow.');
  await body.press('ControlOrMeta+s');
  await expect(saveButton(page)).toHaveText('Saving…');
  await expect(saveButton(page)).toBeDisabled();
  await expect(note(page, 'Saving…')).toBeVisible();
  await body.press('ControlOrMeta+s');

  await expect(note(page, 'Saved')).toBeVisible();
  expect(await writesSince(request, since)).toHaveLength(1);
});

test('typing while a save runs is kept, and counts as unsaved', async ({ page, request }) => {
  await open(page, request);
  const body = page.getByRole('textbox', { name: 'Body' });
  await request.post(`${fakeApi}/actions/__delay?ms=600`);

  await body.fill('One.');
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveText('Saving…');
  await body.press('End');
  await body.pressSequentially(' Two.');

  await expect(saveButton(page)).toHaveText('Save');
  await expect(body).toHaveValue('One. Two.');
  await expect(note(page, 'Unsaved changes')).toBeVisible();
});

test('going Back after a save shows the list with the new title', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Plans', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Plans for 2027');
  await saveButton(page).click();
  await expect(note(page, 'Saved')).toBeVisible();

  await page.goBack();

  const table = page.getByRole('main').getByRole('table');
  await expect(table.getByRole('link', { name: 'Plans for 2027', exact: true })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Plans', exact: true })).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('Save in the header saves, and the status line reads Saved', async ({ page, request }) => {
    const since = await open(page, request);

    await page.getByRole('textbox', { name: 'Body' }).fill('From the phone.');
    await expect(note(page, 'Unsaved changes')).toBeVisible();
    await saveButton(page).click();

    await expect(note(page, 'Saved')).toBeVisible();
    expect((await writesSince(request, since)).map((write) => write.body)).toEqual([{ body: 'From the phone.' }]);
  });
});
