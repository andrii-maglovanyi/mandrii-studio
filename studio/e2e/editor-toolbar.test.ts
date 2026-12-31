import { expect, test, type Locator, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';

// The Markdown toolbar and its shortcuts (specs/studio-editor "Markdown toolbar",
// add-studio-post-editor design.md §5). The commands themselves are unit-tested in
// src/editor/markdown-commands.test.ts; this checks the buttons, keys, focus and undo.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const plans = `/posts/${posts.plans.id}`;

/**
 * Opens the editor once React has taken over the page: WebKit can still be hydrating after
 * the load event, and hydration would put the server's text back into a field just filled.
 */
async function open(page: Page) {
  await page.goto(plans);
  await editorHydrated(page);
}
const names = ['Heading', 'Bold', 'Italic', 'Link', 'Bulleted list', 'Numbered list', 'Quote', 'Code'];

/** The toolbar on screen: the laptop and the phone each have one, the other hidden. */
function toolbar(page: Page) {
  return page.getByRole('toolbar', { name: 'Formatting' }).filter({ visible: true });
}

/** A tool button on screen (WebKit can resolve a role query into the hidden toolbar). */
function tool(page: Page, name: string) {
  return toolbar(page).getByRole('button', { name, exact: true }).filter({ visible: true });
}

function body(page: Page) {
  return page.getByRole('textbox', { name: 'Body' });
}

/** Puts `text` in the body and selects `selected` in it (or places the cursor at its end). */
async function select(field: Locator, text: string, selected?: string) {
  // Typed as input, as the owner would: WebKit keeps no undo step for a value set by fill().
  await field.fill('');
  await field.focus();
  await field.page().keyboard.insertText(text);
  await field.evaluate((el: HTMLTextAreaElement, part) => {
    el.focus();
    const start = part === null ? el.value.length : el.value.indexOf(part);
    el.setSelectionRange(start, part === null ? start : start + part.length);
  }, selected ?? null);
}

async function selectedText(field: Locator): Promise<string> {
  return field.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd));
}

test('the toolbar names every button', async ({ page }) => {
  await open(page);

  await expect(toolbar(page).getByRole('button')).toHaveCount(names.length);
  for (const [i, name] of names.entries()) await expect(toolbar(page).getByRole('button').nth(i)).toHaveAccessibleName(name);
});

test('Bold on a selection wraps it, keeps it selected and keeps focus in the body', async ({ page }) => {
  await open(page);
  await select(body(page), 'Cold and bright.', 'bright');

  await tool(page, 'Bold').click();

  await expect(body(page)).toHaveValue('Cold and **bright**.');
  await expect(body(page)).toBeFocused();
  expect(await selectedText(body(page))).toBe('bright');
  await expect(page.locator('main header').getByRole('status').filter({ visible: true })).toHaveText('Unsaved changes');
});

test('Cmd+K and Ctrl+K insert a link with its text selected', async ({ page }) => {
  await open(page);

  await select(body(page), 'See ');
  await body(page).press('Meta+k');
  await expect(body(page)).toHaveValue('See [text](https://)');
  expect(await selectedText(body(page))).toBe('text');

  await select(body(page), 'See ');
  await body(page).press('Control+k');
  await expect(body(page)).toHaveValue('See [text](https://)');
});

test('Cmd+B and Cmd+I format, and Cmd+Z undoes Bold', async ({ page }) => {
  await open(page);
  await select(body(page), 'Cold and bright.', 'bright');

  await body(page).press('ControlOrMeta+b');
  await expect(body(page)).toHaveValue('Cold and **bright**.');
  await body(page).press('ControlOrMeta+z');
  await expect(body(page)).toHaveValue('Cold and bright.');

  await select(body(page), 'Cold and bright.', 'Cold');
  await body(page).press('ControlOrMeta+i');
  await expect(body(page)).toHaveValue('*Cold* and bright.');
});

test('the keys work only in the body: Cmd+B in the title leaves the body alone', async ({ page }) => {
  await open(page);
  const title = page.getByRole('textbox', { name: 'Title' });

  await title.focus();
  await title.press('ControlOrMeta+b');

  await expect(body(page)).toHaveValue('Ideas for 2027');
  await expect(title).toHaveValue('Plans');
});

test('the toolbar is one tab stop, moved through with the arrow keys', async ({ page }) => {
  await open(page);

  await tool(page, 'Heading').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tool(page, 'Bold')).toBeFocused();
  await page.keyboard.press('Tab');
  // Tab leaves the toolbar instead of visiting each button.
  expect(await toolbar(page).evaluate((bar) => bar.contains(document.activeElement))).toBe(false);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('every tool button is at least 44 by 44 px', async ({ page }) => {
    await open(page);

    for (const name of names) {
      await expect(tool(page, name)).toBeVisible();
      const box = await tool(page, name).boundingBox();
      expect(box!.width, name).toBeGreaterThanOrEqual(44);
      expect(box!.height, name).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  });

  test('the toolbar stays at the top of the screen while a long body scrolls', async ({ page }) => {
    await open(page);
    await body(page).fill('line\n'.repeat(200));

    await page.mouse.wheel(0, 2000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);

    const bar = await toolbar(page).boundingBox();
    const header = await page.locator('main header').boundingBox();
    expect(Math.round(bar!.y)).toBe(Math.round(header!.y + header!.height));
    await expect(tool(page, 'Bold')).toBeInViewport();
  });
});
