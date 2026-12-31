import { expect, test, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { paintedRing } from './focus-ring.ts';

// The editor's two layouts (specs/studio-editor "Editor on a laptop", "Editor on a phone",
// add-studio-post-editor design.md §11): from 1024 px with a content area of at least
// 52 rem, a header, the writing column and a details column; otherwise one column, with
// a Details sheet.
test.use({ baseURL: servers.actions });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const plans = `/posts/${posts.plans.id}`;

function details(page: Page) {
  return page.getByRole('complementary', { name: 'Post details' });
}

function header(page: Page) {
  return page.locator('main header');
}

async function scrollsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

for (const width of [1280, 1024]) {
  test(`at ${String(width)} px the details column is right of the body, with the actions in the header`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(plans);

    const column = details(page);
    await expect(column).toBeVisible();
    const columnBox = await column.boundingBox();
    const bodyBox = await page.getByRole('textbox', { name: 'Body' }).boundingBox();
    expect(columnBox!.x).toBeGreaterThanOrEqual(bodyBox!.x + bodyBox!.width);
    await expect(column.getByText('Draft', { exact: true })).toBeVisible();
    await expect(column.getByText('Created 20 Dec 2026, 09:00')).toBeVisible();
    await expect(column.getByText(/^Updated /)).toBeVisible();
    await expect(column.getByRole('textbox', { name: 'Slug' })).toHaveValue('plans');
    await expect(column.getByRole('list', { name: 'Tags' })).toHaveText('Go');
    await expect(header(page).getByRole('button', { name: 'Save', exact: true }).filter({ visible: true })).toBeVisible();
    await expect(header(page).getByRole('button', { name: 'Publish', exact: true }).filter({ visible: true })).toBeVisible();
    await expect(header(page).getByRole('button', { name: 'Details' }).filter({ visible: true })).toHaveCount(0);
    expect(await scrollsSideways(page)).toBe(false);
  });
}

/** The visible header buttons' names, left to right. */
async function headerButtons(page: Page): Promise<string[]> {
  return header(page)
    .getByRole('button')
    .filter({ visible: true })
    .evaluateAll((buttons) =>
      buttons
        .map((button) => ({ name: button.textContent?.trim() ?? '', x: button.getBoundingClientRect().x }))
        .sort((a, b) => a.x - b.x)
        .map(({ name }) => name),
    );
}

function headerButton(page: Page, name: string) {
  return header(page).getByRole('button', { name, exact: true }).filter({ visible: true });
}

async function rightEdge(page: Page): Promise<number> {
  const box = await headerButton(page, 'Save').boundingBox();
  return Math.round(box!.x + box!.width);
}

// The laptop header's buttons keep their places after a publication change (specs/studio-editor
// "Editor on a laptop", improve-studio-editor-usability design.md §1): Save last, always.
test('Save stays the last header button, at the same place, through Publish and Unpublish', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(plans);
  await editorHydrated(page);

  expect(await headerButtons(page)).toEqual(['Publish', 'Save']);
  const before = await rightEdge(page);

  await headerButton(page, 'Publish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(headerButton(page, 'Unpublish')).toBeEnabled();
  expect(await headerButtons(page)).toEqual(['Unpublish', 'Save']);
  expect(await rightEdge(page)).toBe(before);

  await headerButton(page, 'Unpublish').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect(headerButton(page, 'Publish')).toBeEnabled();
  expect(await headerButtons(page)).toEqual(['Publish', 'Save']);
  expect(await rightEdge(page)).toBe(before);
});

const orange = 'rgb(194, 65, 12)'; // --color-primary in light
const white = 'rgb(255, 255, 255)'; // the outline button's --color-background in light

for (const { name, path, main, other } of [
  { name: 'Publish for a draft', path: plans, main: 'Publish', other: 'Save' },
  { name: 'Save for a published post', path: `/posts/${posts.hello.id}`, main: 'Save', other: 'Unpublish' },
]) {
  test(`the main action has the orange fill: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const fill = (button: string) => expect.poll(() => headerButton(page, button).evaluate((el) => getComputedStyle(el).backgroundColor));
    await page.goto(path);
    await editorHydrated(page);
    await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');

    await fill(main).toBe(orange);
    await fill(other).toBe(white);
  });
}

// A disabled filled Save shows the muted fill, not a faded orange that still looks active
// (specs/studio-editor "Disabled Save looks inactive", "Disabled Save on a phone").
const mutedColours = {
  light: { fill: 'rgb(241, 245, 249)', text: 'rgb(93, 107, 127)' },
  dark: { fill: 'rgb(39, 39, 42)', text: 'rgb(161, 161, 170)' },
};
for (const scheme of ['light', 'dark'] as const) {
  for (const { where, width, path } of [
    { where: 'a published post at 1280 px', width: 1280, path: `/posts/${posts.hello.id}` },
    { where: 'a draft at 375 px', width: 375, path: plans },
  ]) {
    test(`a disabled Save looks inactive: ${where}, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await editorHydrated(page);
      const save = headerButton(page, 'Save');

      await expect(save).toBeDisabled();
      const style = () => save.evaluate((el) => { const s = getComputedStyle(el); return { fill: s.backgroundColor, text: s.color, opacity: s.opacity }; });
      await expect.poll(style).toEqual({ ...mutedColours[scheme], opacity: '1' });
    });
  }
}

test('a published post shows its publication date and offers Unpublish', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/posts/${posts.hello.id}`);

  await expect(details(page).getByText('Published', { exact: true })).toBeVisible();
  await expect(details(page).getByText('Published 1 Dec 2026, 09:00')).toBeVisible();
  await expect(header(page).getByRole('button', { name: 'Unpublish' }).filter({ visible: true })).toBeVisible();
});

test('at 1024 px with 200% text the editor is one column and does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(plans);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  await expect(details(page)).toBeHidden();
  await expect(header(page).getByRole('button', { name: 'Details' })).toBeVisible();
  expect(await scrollsSideways(page)).toBe(false);
});

test('the details column\'s hairline runs to the bottom of the window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(plans);

  const box = await details(page).boundingBox();
  expect(Math.round(box!.y + box!.height)).toBe(800);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  // The status row under the bar holds the status, the note and Publish or Unpublish
  // (specs/studio-editor "Editor on a phone", improve-studio-editor-usability design.md §2).
  test('one column: Details and Save in the bar, then Draft, the note and Publish, and nothing scrolls sideways', async ({ page }) => {
    await page.goto(plans);
    await editorHydrated(page);
    await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');

    await expect(details(page)).toBeHidden();
    const bar = await header(page).getByRole('link', { name: 'Posts' }).boundingBox();
    const row = await header(page).getByText('Draft', { exact: true }).filter({ visible: true }).boundingBox();
    for (const name of ['Details', 'Save']) {
      const box = await headerButton(page, name).boundingBox();
      expect(Math.abs(box!.y + box!.height / 2 - (bar!.y + bar!.height / 2)), `${name} is in the bar`).toBeLessThan(4);
    }
    const publish = await headerButton(page, 'Publish').boundingBox();
    expect(publish!.y, 'Publish is under the bar').toBeGreaterThanOrEqual(bar!.y + bar!.height);
    expect(Math.abs(publish!.y + publish!.height / 2 - (row!.y + row!.height / 2)), 'Publish is in the status row').toBeLessThan(4);
    await expect(header(page).getByText('Unsaved changes').filter({ visible: true })).toBeVisible();
    expect(await scrollsSideways(page)).toBe(false);
  });

  test('a published post offers Unpublish in the status row, and Save keeps the orange fill', async ({ page }) => {
    await page.goto(`/posts/${posts.hello.id}`);
    await editorHydrated(page);
    await page.getByRole('textbox', { name: 'Body' }).fill('Changed.');

    await expect(header(page).getByText('Published', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(headerButton(page, 'Unpublish')).toBeVisible();
    await expect.poll(() => headerButton(page, 'Save').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(orange);
  });

  // specs/studio-editor "Busy while publishing", "Busy, then a failure".
  test.describe('busy', () => {
    test.afterEach(async ({ request }) => {
      await request.post(`${fakeApi}/actions/__release`);
    });

    test('during Save and publish, Save and Publish are disabled; after success Unpublish is enabled', async ({ page, request }) => {
      await page.goto(plans);
      await editorHydrated(page);
      await page.getByRole('textbox', { name: 'Body' }).fill('Ready.');
      await request.post(`${fakeApi}/actions/__hold`);

      await headerButton(page, 'Publish').click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Save and publish' }).click();
      await expect(headerButton(page, 'Publish')).toBeDisabled();
      await expect(header(page).getByRole('button', { name: /^Sav/ }).filter({ visible: true })).toBeDisabled();

      await request.post(`${fakeApi}/actions/__release`);
      await expect(headerButton(page, 'Unpublish')).toBeEnabled();
    });

    test('during a publication that fails, Save and Publish are disabled; afterwards Publish is enabled', async ({ page, request }) => {
      await page.goto(plans);
      await editorHydrated(page);
      await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=500`);
      await request.post(`${fakeApi}/actions/__hold`);

      await headerButton(page, 'Publish').click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
      await expect(headerButton(page, 'Publish')).toBeDisabled();
      await expect(headerButton(page, 'Save')).toBeDisabled();

      await request.post(`${fakeApi}/actions/__release`);
      await expect(page.getByRole('region', { name: 'Notifications' }).getByText(`Couldn't publish "Plans". Try again.`)).toBeVisible();
      await expect(headerButton(page, 'Publish')).toBeEnabled();
      await expect(headerButton(page, 'Unpublish')).toHaveCount(0);
    });
  });

  test('Publish in the status row: Cancel and Escape each return focus to it', async ({ page }) => {
    await page.goto(plans);
    await editorHydrated(page);
    const publish = headerButton(page, 'Publish');

    await publish.click();
    await page.getByRole('alertdialog', { name: 'Publish "Plans"?' }).getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await expect(publish).toBeFocused();

    await publish.click();
    await expect(page.getByRole('alertdialog', { name: 'Publish "Plans"?' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await expect(publish).toBeFocused();
  });

  test('the header controls are at least 44 by 44 px', async ({ page }) => {
    await page.goto(plans);

    for (const control of [
      header(page).getByRole('link', { name: 'Posts' }),
      header(page).getByRole('button', { name: 'Details' }),
      header(page).getByRole('button', { name: 'Save', exact: true }).filter({ visible: true }),
      headerButton(page, 'Publish'),
    ]) {
      const box = await control.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('Details opens a bottom sheet with the details and no Publish, and Escape returns focus to Details', async ({ page }) => {
    await page.goto(plans);
    const button = header(page).getByRole('button', { name: 'Details' });

    await button.click();
    const sheet = page.getByRole('dialog', { name: 'Plans' });
    await expect(sheet).toBeVisible();
    // Focus goes to the sheet's title, not into the slug field, which would open the keyboard.
    await expect(sheet.getByRole('heading', { name: 'Plans' })).toBeFocused();
    await expect(sheet.getByText('Created 20 Dec 2026, 09:00')).toBeVisible();
    await expect(sheet.getByRole('textbox', { name: 'Slug' })).toHaveValue('plans');
    await expect(sheet.getByRole('list', { name: 'Tags' })).toHaveText('Go');
    await expect(sheet.getByRole('button', { name: /publish/i })).toHaveCount(0);
    // It slides in from below: its bottom reaches the window's once it has settled.
    await expect.poll(async () => { const box = await sheet.boundingBox(); return Math.round(box!.y + box!.height); }).toBe(760);

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('the header stays at the top while a long body scrolls', async ({ page }) => {
    await page.goto(plans);
    await editorHydrated(page);
    await page.getByRole('textbox', { name: 'Body' }).fill('line\n'.repeat(200));

    await page.mouse.wheel(0, 2000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);

    const box = await header(page).boundingBox();
    expect(box!.y).toBe(0);
    await expect(header(page).getByRole('button', { name: 'Save', exact: true }).filter({ visible: true })).toBeInViewport();
  });
});

test('focus on the Posts link and the title field paints a whole ring', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(plans);
  await editorHydrated(page);

  for (const target of [header(page).getByRole('link', { name: 'Posts' }), page.getByRole('textbox', { name: 'Title' })]) {
    await target.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    const sides = await paintedRing(page, target);
    for (const [side, pixels] of Object.entries(sides)) expect(pixels, `${side} edge of the focus ring`).toBeGreaterThan(8);
  }
});

// specs/studio-editor "Larger text on a phone", "Narrow phone", "Toolbar stays reachable":
// the status row's action wraps rather than widening the page, and the toolbar stays right under
// the measured header, status row included.
for (const { name, width, large } of [
  { name: '375 px at 200% text', width: 375, large: true },
  { name: '320 px', width: 320, large: false },
  { name: '375 px', width: 375, large: false },
]) {
  test(`phone at ${name}: controls fit, nothing scrolls sideways, the toolbar is under the header`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto(plans);
    await editorHydrated(page);
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    // With a change, the status row holds its longest note, "Unsaved changes".
    await page.getByRole('textbox', { name: 'Title' }).fill('Plans for 2027');
    await expect(header(page).getByText('Unsaved changes').filter({ visible: true })).toBeVisible();

    expect(await scrollsSideways(page)).toBe(false);
    for (const control of [header(page).getByRole('link', { name: 'Posts' }), headerButton(page, 'Details'), headerButton(page, 'Save'), headerButton(page, 'Publish')]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const box = await control.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    const tools = page.getByRole('toolbar', { name: 'Formatting' }).filter({ visible: true }).getByRole('button');
    await expect(tools).toHaveCount(8);
    for (const tool of await tools.all()) {
      await expect(tool).toBeInViewport({ ratio: 1 });
      const box = await tool.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(38);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    const bar = page.getByRole('toolbar', { name: 'Formatting' }).filter({ visible: true });
    const underHeader = async () => {
      const barBox = await bar.boundingBox();
      const headerBox = await header(page).boundingBox();
      return Math.round(barBox!.y) - Math.round(headerBox!.y + headerBox!.height);
    };
    expect(await underHeader()).toBeGreaterThanOrEqual(0);
    await page.getByRole('textbox', { name: 'Body' }).fill('line\n'.repeat(200));
    await page.mouse.wheel(0, 3000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
    expect(await underHeader()).toBe(0);
  });
}

test.describe('at 200% text (Impeccable audit, add-studio-post-editor 10.1)', () => {
  async function large(page: Page, width: number) {
    await page.setViewportSize({ width, height: 760 });
    await page.goto(plans);
    await editorHydrated(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  }

  test('at 375 px the header keeps Posts, Details and Save on screen, and nothing scrolls sideways', async ({ page }) => {
    await large(page, 375);

    for (const control of [
      header(page).getByRole('link', { name: 'Posts' }),
      header(page).getByRole('button', { name: 'Details' }),
      header(page).getByRole('button', { name: 'Save', exact: true }).filter({ visible: true }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    expect(await scrollsSideways(page)).toBe(false);
  });

  for (const width of [375, 1024]) {
    test(`at ${String(width)} px the tool buttons share one row and the row stays under the header`, async ({ page }) => {
      await large(page, width);
      const bar = page.getByRole('toolbar', { name: 'Formatting' }).filter({ visible: true });

      const tops = await bar.getByRole('button').evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      await page.getByRole('textbox', { name: 'Body' }).fill('line\n'.repeat(200));
      await page.mouse.wheel(0, 3000);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
      const barBox = await bar.boundingBox();
      const headerBox = await header(page).boundingBox();
      expect(Math.round(barBox!.y)).toBe(Math.round(headerBox!.y + headerBox!.height));
    });
  }
});
