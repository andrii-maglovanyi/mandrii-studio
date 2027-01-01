import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { recordedRequests } from './requests.ts';
import { openList } from './list-page.ts';

// The unsaved-changes guard (specs/studio-editor "Unsaved changes are announced and guarded",
// add-studio-post-editor design.md §7): the studio's own links ask first, and the browser asks
// before a reload or close. The browser's Back button can't be guarded (design.md §8).
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const plans = `/posts/${posts.plans.id}`;

async function open(page: Page) {
  await page.goto(plans);
  await editorHydrated(page);
}

function postsLink(page: Page) {
  return page.locator('main header').getByRole('link', { name: 'Posts' });
}

function railLink(page: Page) {
  return page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Posts' });
}

function leaveDialog(page: Page) {
  return page.getByRole('alertdialog', { name: 'Leave without saving?' });
}

for (const [name, link] of [
  ['the editor’s Posts link', postsLink],
  ['the rail’s Posts link', railLink],
] as const) {
  test(`with unsaved changes ${name} asks first, Cancel focused, and Leave goes`, async ({ page }) => {
    await open(page);
    await page.getByRole('textbox', { name: 'Title' }).fill('Plans changed');

    await link(page).click();

    await expect(leaveDialog(page)).toBeVisible();
    await expect(leaveDialog(page)).toContainText('Your changes to "Plans changed" will be lost.');
    await expect(leaveDialog(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`${plans}$`));
    await leaveDialog(page).getByRole('button', { name: 'Leave' }).click();

    await expect(page).toHaveURL(`${servers.actions}/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Posts');
  });
}

test('Escape keeps the owner in the editor with every value, focus back on the link', async ({ page }) => {
  await open(page);
  await page.getByRole('textbox', { name: 'Title' }).fill('Plans changed');

  await postsLink(page).focus();
  await page.keyboard.press('Enter');
  await expect(leaveDialog(page)).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(leaveDialog(page)).toBeHidden();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Plans changed');
  await expect(postsLink(page)).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`${plans}$`));
});

test('a reload with unsaved changes gets the browser’s leave prompt', async ({ page }) => {
  await open(page);
  await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
  const prompts: string[] = [];
  page.on('dialog', async (dialog) => {
    prompts.push(dialog.type());
    await dialog.dismiss();
  });

  // The dismissed prompt keeps the page, so this reload never finishes; the test doesn't wait for it.
  void page.reload().catch(() => undefined);

  await expect.poll(() => prompts).toEqual(['beforeunload']);
});

test('with nothing unsaved, links go at once and the browser doesn’t ask', async ({ page }) => {
  await open(page);
  const prompts: string[] = [];
  page.on('dialog', async (dialog) => {
    prompts.push(dialog.type());
    await dialog.accept();
  });
  await page.getByRole('textbox', { name: 'Title' }).fill('Plans');

  await page.reload();
  await postsLink(page).click();

  await expect(page).toHaveURL(`${servers.actions}/`);
  await expect(leaveDialog(page)).toHaveCount(0);
  expect(prompts).toEqual([]);
});

test('a Cmd-click with unsaved changes opens the link elsewhere and asks nothing', async ({ page, context }) => {
  await open(page);
  await page.getByRole('textbox', { name: 'Title' }).fill('Plans changed');

  const opened = context.waitForEvent('page');
  await postsLink(page).click({ modifiers: ['ControlOrMeta'] });
  await opened;

  await expect(leaveDialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${plans}$`));
});

test('outside the editor the rail’s Posts link just goes', async ({ page }) => {
  await openList(page, '/?status=draft');

  await railLink(page).click();

  await expect(page).toHaveURL(`${servers.actions}/`);
  await expect(leaveDialog(page)).toHaveCount(0);
});

// Second code review: focus goes back to the link that asked even when the click didn't focus
// it (Safari doesn't focus links on click).
test('Cancel returns focus to the link even when its click didn’t focus it', async ({ page }) => {
  await open(page);
  await page.getByRole('textbox', { name: 'Title' }).fill('Plans changed');

  await postsLink(page).evaluate((link: HTMLElement) => link.click());
  await expect(leaveDialog(page)).toBeVisible();
  await leaveDialog(page).getByRole('button', { name: 'Cancel' }).click();

  await expect(leaveDialog(page)).toBeHidden();
  await expect(postsLink(page)).toBeFocused();
});

// A name typed in the tag field and not added is an unsaved change (specs/studio-editor
// "A typed tag is an unsaved change", improve-studio-editor-usability design.md §3).
test('a typed tag alone reads Unsaved changes, and a studio link asks first', async ({ page }) => {
  await open(page);
  await page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Add a tag' }).fill('Rust');

  await expect(page.locator('main header').getByRole('status').filter({ visible: true })).toHaveText('Unsaved changes');
  await postsLink(page).click();

  await expect(leaveDialog(page)).toBeVisible();
});

test('spaces typed in the tag field are no unsaved change', async ({ page }) => {
  await open(page);
  await page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Add a tag' }).fill('   ');

  await postsLink(page).click();

  await expect(page).toHaveURL(`${servers.actions}/`);
});

// A studio link followed during a save waits for it (specs/studio-editor "A studio link followed
// during a save waits for it", improve-studio-editor-usability design.md §5).
test.describe('a link followed during a save', () => {
  test.afterEach(async ({ request }) => {
    await request.post(`${fakeApi}/actions/__release`);
  });

  function saveButton(page: Page) {
    return page.locator('main header').getByRole('button', { name: /^Sav/ }).filter({ visible: true });
  }

  async function saveHeld(page: Page, request: APIRequestContext) {
    await page.getByRole('textbox', { name: 'Title' }).fill('Plans for 2027');
    await request.post(`${fakeApi}/actions/__hold`);
    await saveButton(page).click();
    await expect(saveButton(page)).toHaveText('Saving…');
  }

  test('waits, then leaves once the save succeeds', async ({ page, request }) => {
    await open(page);
    await saveHeld(page, request);

    await postsLink(page).click();
    // The click has been handled once the save's request is waiting at the API: nothing has left or asked.
    await expect.poll(async () => (await recordedRequests(request)).filter((recorded) => recorded.method === 'PATCH').length).toBeGreaterThan(0);
    await expect(leaveDialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${plans}$`));

    await request.post(`${fakeApi}/actions/__release`);
    await expect(page).toHaveURL(`${servers.actions}/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Posts');
    await expect(leaveDialog(page)).toHaveCount(0);
  });

  test('typing while it waits opens the leave dialog afterwards, keeping the text', async ({ page, request }) => {
    await open(page);
    await saveHeld(page, request);

    await postsLink(page).click();
    await page.getByRole('textbox', { name: 'Body' }).fill('Typed while saving.');
    await request.post(`${fakeApi}/actions/__release`);

    await expect(leaveDialog(page)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${plans}$`));
    // Behind the modal dialog the page is out of the accessibility tree: read the field itself.
    await expect(page.locator('textarea[aria-label="Body"]')).toHaveValue('Typed while saving.');
  });

  test('a failed save opens the leave dialog, with the save’s toast', async ({ page, request }) => {
    await open(page);
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500&route=change`);
    await saveHeld(page, request);

    await postsLink(page).click();
    await request.post(`${fakeApi}/actions/__release`);

    await expect(leaveDialog(page)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Notifications' }).getByText("Couldn't save the post. Try again.")).toBeVisible();
  });

  test('a second link while one waits does nothing: the first one’s address opens', async ({ page, request }) => {
    await page.goto('/?status=draft');
    await page.getByRole('link', { name: 'Plans', exact: true }).click();
    await editorHydrated(page);
    await saveHeld(page, request);

    await postsLink(page).click();
    await railLink(page).click();
    await request.post(`${fakeApi}/actions/__release`);

    await expect(page).toHaveURL(`${servers.actions}/?status=draft`);
  });

  // Code review: a link followed during a publication change waits for it too, so the list it
  // opens shows the change. Next's router does this itself: it waits for a running Server Action
  // before it navigates. Green with and without a hold in the editor.
  test('during a publication, the link waits for it, then the list shows the post published', async ({ page, request }) => {
    await page.goto('/?status=draft');
    await page.getByRole('link', { name: 'Plans', exact: true }).click();
    await editorHydrated(page);
    await request.post(`${fakeApi}/actions/__hold`);
    await page.locator('main header').getByRole('button', { name: 'Publish', exact: true }).filter({ visible: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
    await expect.poll(async () => (await recordedRequests(request)).filter((recorded) => recorded.method === 'PUT' && recorded.path.endsWith('/publication')).length).toBeGreaterThan(0);

    await postsLink(page).click();
    await expect(leaveDialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${plans}$`));

    await request.post(`${fakeApi}/actions/__release`);
    await expect(page).toHaveURL(`${servers.actions}/?status=draft`);
    await expect(page.getByRole('main').getByRole('table').getByRole('link', { name: 'Plans', exact: true })).toHaveCount(0);
  });

  test('a Cmd/Ctrl-click opens a new tab as before, with no dialog', async ({ page, request, context }) => {
    await open(page);
    await saveHeld(page, request);

    const opened = context.waitForEvent('page');
    await postsLink(page).click({ modifiers: ['ControlOrMeta'] });
    await opened;

    await expect(leaveDialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${plans}$`));
  });
});
