import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { posts, secretDetail } from './fixtures.ts';
import { editorHydrated } from './hydration.ts';
import { recordedRequests } from './requests.ts';
import { toastRegion } from './toast-locators.ts';

// Saving an existing post (specs/studio-editor "Save sends only what changed", "An empty
// title means no title", specs/studio-site "The list is always current",
// add-studio-post-editor design.md §1, §3). The actions API starts as Plans (draft, body
// "Ideas for 2027", tag Go), Hello (published) and the untitled draft from 27 December 2026
// (slug sea-walk, which doesn't follow a title).
test.use({ baseURL: servers.actions });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
// A test that holds the API's answers and fails before releasing them leaves nothing waiting.
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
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
  await editorHydrated(page);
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
  // The change has reached the editor before the shortcut asks it to save.
  await expect(note(page, 'Unsaved changes')).toBeVisible();
  const meta = await body.evaluate((el) => {
    const event = new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(meta).toBe(true);
  await expect(note(page, 'Saved')).toBeVisible();

  await body.fill('Second.');
  await expect(note(page, 'Unsaved changes')).toBeVisible();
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
  await request.post(`${fakeApi}/actions/__hold`);

  await body.fill('Slow.');
  await body.press('ControlOrMeta+s');
  await expect(saveButton(page)).toHaveText('Saving…');
  await expect(saveButton(page)).toBeDisabled();
  await expect(note(page, 'Saving…')).toBeVisible();
  await body.press('ControlOrMeta+s');

  await request.post(`${fakeApi}/actions/__release`);
  await expect(note(page, 'Saved')).toBeVisible();
  expect(await writesSince(request, since)).toHaveLength(1);
});

test('typing while a save runs is kept, and counts as unsaved', async ({ page, request }) => {
  await open(page, request);
  const body = page.getByRole('textbox', { name: 'Body' });
  await request.post(`${fakeApi}/actions/__hold`);

  await body.fill('One.');
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveText('Saving…');
  await body.press('End');
  await body.pressSequentially(' Two.');

  await request.post(`${fakeApi}/actions/__release`);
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

test.describe('save problems (specs/studio-editor "Save problems are shown in the studio’s words")', () => {
  /** The message shown with a field: its accessible description is checked in 6.4. */
  function problem(page: Page, text: string) {
    return page.getByText(text, { exact: true }).filter({ visible: true });
  }

  test('a title of 201 characters, or of spaces, is shown under the title and nothing is sent', async ({ page, request }) => {
    const since = await open(page, request);
    const title = page.getByRole('textbox', { name: 'Title' });

    await title.fill('a'.repeat(201));
    await saveButton(page).click();
    await expect(problem(page, 'Use at most 200 characters.')).toBeVisible();

    await title.fill('   ');
    await saveButton(page).click();
    await expect(problem(page, 'Add a visible character, or leave the title empty.')).toBeVisible();

    expect(await writesSince(request, since)).toEqual([]);
    await expect(title).toHaveValue('   ');
    await expect(note(page, 'Unsaved changes')).toBeVisible();
  });

  test('a body of 100 001 characters, or with NUL, is shown under the body and nothing is sent', async ({ page, request }) => {
    const since = await open(page, request);
    const body = page.getByRole('textbox', { name: 'Body' });

    await body.fill('a'.repeat(100_001));
    await saveButton(page).click();
    await expect(problem(page, 'Use at most 100 000 characters.')).toBeVisible();

    await body.fill('Cold\u0000');
    await saveButton(page).click();
    await expect(problem(page, 'Remove the NUL character (U+0000).')).toBeVisible();

    expect(await writesSince(request, since)).toEqual([]);
  });

  test('a slug of 101 characters, or not a slug, is shown under the slug and nothing is sent', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const since = await open(page, request);
    const slug = page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Slug' });

    await slug.fill('a'.repeat(101));
    await saveButton(page).click();
    await expect(problem(page, 'Use at most 100 characters.')).toBeVisible();

    await slug.fill('Hello World');
    await saveButton(page).click();
    await expect(problem(page, 'Use lowercase letters a-z, digits and single hyphens.')).toBeVisible();

    expect(await writesSince(request, since)).toEqual([]);
  });

  test('a fixed field loses its message once it is saved', async ({ page, request }) => {
    await open(page, request);
    const title = page.getByRole('textbox', { name: 'Title' });

    await title.fill('   ');
    await saveButton(page).click();
    await expect(problem(page, 'Add a visible character, or leave the title empty.')).toBeVisible();
    await title.fill('Plans, fixed');
    await saveButton(page).click();

    await expect(note(page, 'Saved')).toBeVisible();
    await expect(problem(page, 'Add a visible character, or leave the title empty.')).toHaveCount(0);
  });

  test('a taken slug is shown under the slug, with every value kept', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, request);
    const slug = page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Slug' });

    await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');
    await slug.fill('hello');
    await saveButton(page).click();

    await expect(problem(page, 'Another post uses this slug.')).toBeVisible();
    await expect(slug).toHaveValue('hello');
    await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue('Changed.');
    await expect(note(page, 'Unsaved changes')).toBeVisible();
  });

  test('a post deleted meanwhile says so, keeping the values to copy', async ({ page, request }) => {
    await open(page, request);
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=404&route=change`);

    await page.getByRole('textbox', { name: 'Body' }).fill('Keep me.');
    await saveButton(page).click();

    await expect(toastRegion(page).getByText('This post no longer exists.')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Body' })).toHaveValue('Keep me.');
  });

  test('any other failure is a toast with nothing from the API', async ({ page, request }) => {
    await open(page, request);
    await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500&route=change`);

    await page.getByRole('textbox', { name: 'Body' }).fill('Again.');
    await saveButton(page).click();

    await expect(toastRegion(page).getByText("Couldn't save the post. Try again.")).toBeVisible();
    await expect(page.locator('body')).not.toContainText(secretDetail);
    await expect(note(page, 'Unsaved changes')).toBeVisible();
  });
});

// Code review of add-studio-post-editor: a Server Action call that never answers (the
// network drops, the studio restarts) must leave the editor usable, with the usual toast.
test.describe('a Server Action call that fails on the way', () => {
  async function failActions(page: Page) {
    await page.route('**/*', (route) =>
      route.request().method() === 'POST' && route.request().headers()['next-action'] !== undefined ? route.abort('failed') : route.fallback(),
    );
  }

  test('saving a post shows the save toast and keeps it unsaved and editable', async ({ page, request }) => {
    await open(page, request);
    await failActions(page);

    await page.getByRole('textbox', { name: 'Body' }).fill('Lost on the way?');
    await saveButton(page).click();

    await expect(toastRegion(page).getByText("Couldn't save the post. Try again.")).toBeVisible();
    await expect(note(page, 'Unsaved changes')).toBeVisible();
    await expect(saveButton(page)).toBeEnabled();
  });

  test('creating a post shows the save toast, unlocks its fields and still asks before leaving', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/posts/new');
    await editorHydrated(page);
    await failActions(page);

    await page.getByRole('textbox', { name: 'Title' }).fill('Sea walk');
    await saveButton(page).click();

    await expect(toastRegion(page).getByText("Couldn't save the post. Try again.")).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Title' })).toBeEditable();
    await expect(saveButton(page)).toBeEnabled();
    await header(page).getByRole('link', { name: 'Posts' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Leave without saving?' })).toBeVisible();
  });

  test('publishing shows the publish toast and offers Publish again', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, request);
    await failActions(page);
    const publish = header(page).getByRole('button', { name: 'Publish', exact: true });

    await publish.click();
    await page.getByRole('alertdialog', { name: 'Publish "Plans"?' }).getByRole('button', { name: 'Publish', exact: true }).click();

    await expect(toastRegion(page).getByText('Couldn\'t publish "Plans". Try again.')).toBeVisible();
    await expect(publish).toBeEnabled();
  });
});

// Code review of add-studio-post-editor: a refused save moves focus to the first field with
// a problem, so it is seen (on a phone, in the Details sheet) and its message is read out.
test.describe('focus after a refused save', () => {
  function sheet(page: Page) {
    return page.getByRole('dialog', { name: 'Plans' });
  }

  test('on a laptop, the slug field with the problem gets focus', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, request);
    const slug = page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Slug' });

    await slug.fill('Hello World');
    await saveButton(page).click();

    await expect(slug).toBeFocused();
  });

  test('a title problem found from Preview returns to Write with the title focused', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, request);

    await page.getByRole('textbox', { name: 'Title' }).fill('   ');
    await page.getByRole('tab', { name: 'Preview' }).click();
    await saveButton(page).click();

    await expect(page.getByRole('tab', { name: 'Write' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  });

  // Publish checks the slug before its dialog (improve-studio-editor-usability design.md §3).
  test('Publish with a bad slug leaves focus on the slug, not on Publish', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, request);
    const slug = page.getByRole('complementary', { name: 'Post details' }).getByRole('textbox', { name: 'Slug' });

    await slug.fill('Hello World');
    await header(page).getByRole('button', { name: 'Publish', exact: true }).click();

    await expect(slug).toBeFocused();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 375, height: 760 } });

    test('a slug problem opens the Details sheet with the slug focused', async ({ page, request }) => {
      await open(page, request);
      await header(page).getByRole('button', { name: 'Details' }).click();
      await sheet(page).getByRole('textbox', { name: 'Slug' }).fill('Hello World');
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toBeHidden();

      await saveButton(page).click();

      await expect(sheet(page).getByRole('textbox', { name: 'Slug' })).toBeFocused();
      await expect(sheet(page).getByText('Use lowercase letters a-z, digits and single hyphens.')).toBeVisible();
    });

    test('a taken slug after Save and publish from the status row reopens the sheet at the slug', async ({ page, request }) => {
      await open(page, request);
      const since = (await recordedRequests(request)).length;
      await header(page).getByRole('button', { name: 'Details' }).click();
      await sheet(page).getByRole('textbox', { name: 'Slug' }).fill('hello');
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toBeHidden();
      await header(page).getByRole('button', { name: 'Publish', exact: true }).filter({ visible: true }).click();
      await page.getByRole('alertdialog', { name: 'Publish "Plans"?' }).getByRole('button', { name: 'Save and publish' }).click();

      await expect(sheet(page).getByText('Another post uses this slug.')).toBeVisible();
      await expect(sheet(page).getByRole('textbox', { name: 'Slug' })).toBeFocused();
      // Code review: the outcome is said too, and nothing was published.
      await expect(toastRegion(page).getByText('Not published: fix the slug, then publish.')).toBeVisible();
      const publications = (await recordedRequests(request)).slice(since).filter((recorded) => recorded.path.endsWith('/publication'));
      expect(publications).toEqual([]);
    });
  });
});

// Second code review: a message left by a first save is shown only on the post it is about.
test('a message left for another post isn’t shown on this one', async ({ page, request }) => {
  await page.goto('/');
  await page.evaluate(() => sessionStorage.setItem('studio:pending-toast', JSON.stringify({ postId: '00000000-0000-4000-8000-000000000999', toasts: [{ type: 'error', title: 'Meant for another post.' }] })));

  await open(page, request);

  // The editor reads the message once on load and removes it, shown or not.
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('studio:pending-toast'))).toBeNull();
  await expect(toastRegion(page).getByText('Meant for another post.')).toHaveCount(0);
});

// Third code review: a later successful save closes the earlier save's failure toast.
test('a save that works after one that failed closes the failure toast', async ({ page, request }) => {
  await open(page, request);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500&route=change`);
  await page.getByRole('textbox', { name: 'Body' }).fill('Again.');
  await saveButton(page).click();
  await expect(toastRegion(page).getByText("Couldn't save the post. Try again.")).toBeVisible();

  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=none&route=change`);
  await saveButton(page).click();

  await expect(note(page, 'Saved')).toBeVisible();
  await expect(toastRegion(page).getByText("Couldn't save the post. Try again.")).toHaveCount(0);
});
