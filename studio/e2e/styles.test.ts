import { expect, test, type Locator, type Page } from '@playwright/test';

// The styles that matter for using the studio, checked so a restyle (add-tailwind) can't
// quietly lose them: touch targets, visible links and focus, the status colours in both
// themes, and the page width. Colours are the studio's palette values, written out here.
test.use({ javaScriptEnabled: false });

const light = {
  background: 'rgb(255, 255, 255)',
  text: 'rgb(30, 41, 59)',
  border: 'rgb(226, 232, 240)',
  link: 'rgb(194, 65, 12)',
  muted: 'rgb(93, 107, 127)',
  button: { bg: 'rgb(194, 65, 12)', text: 'rgb(255, 255, 255)' },
  draft: { bg: 'rgb(255, 247, 230)', text: 'rgb(107, 74, 0)' },
  published: { bg: 'rgb(233, 247, 238)', text: 'rgb(29, 91, 44)' },
};
const dark = {
  background: 'rgb(15, 23, 42)',
  text: 'rgb(226, 232, 240)',
  border: 'rgb(51, 65, 85)',
  link: 'rgb(251, 146, 60)',
  muted: 'rgb(148, 163, 184)',
  button: { bg: 'rgb(251, 146, 60)', text: 'rgb(15, 23, 42)' },
  draft: { bg: 'rgb(51, 41, 15)', text: 'rgb(245, 213, 138)' },
  published: { bg: 'rgb(17, 48, 29)', text: 'rgb(168, 220, 181)' },
};

async function expectAtLeast44Tall(target: Locator, name: string) {
  const box = await target.boundingBox();
  expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
}

function list(page: Page) {
  return page.getByRole('main').locator('ol');
}

test.describe('at 375 CSS pixels wide', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('every link and control in the list is at least 44 px tall', async ({ page }) => {
    await page.goto('/?tag=long');
    const main = page.getByRole('main');
    const first = list(page).locator('> li').first();

    // A one-line title: the long first title wraps to about 94 px whatever its min-height.
    await expectAtLeast44Tall(list(page).getByRole('link', { name: 'Hello', exact: true }), 'one-line title');
    await expectAtLeast44Tall(first.getByRole('list', { name: 'Tags' }).getByRole('link').first(), 'tag link');
    await expectAtLeast44Tall(main.getByRole('link', { name: 'Remove tag' }), 'Remove tag');
    await expectAtLeast44Tall(main.getByRole('link', { name: 'Next page' }), 'Next page');
    for (const label of ['Status', 'Sort by', 'Order']) {
      await expectAtLeast44Tall(main.getByLabel(label), label);
    }
    await expectAtLeast44Tall(main.getByRole('button', { name: 'Show' }), 'Show');

    await page.goto('/?cursor=end');
    await expectAtLeast44Tall(main.getByRole('link', { name: 'First page' }), 'First page');

    await page.goto('/?status=archived');
    await expectAtLeast44Tall(main.getByRole('link', { name: 'Show all posts' }), 'message link');
  });
});

for (const [scheme, colours] of [
  ['light', light],
  ['dark', dark],
] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('the page, links and status words use the theme colours', async ({ page }) => {
      await page.goto('/');

      await expect(page.locator('body')).toHaveCSS('background-color', colours.background);
      const title = list(page).locator('> li').first().getByRole('link').first();
      await expect(title).toHaveCSS('color', colours.link);
      await expect(title).toHaveCSS('text-decoration-line', 'underline');

      const draft = list(page).getByText('Draft', { exact: true }).first();
      await expect(draft).toHaveCSS('background-color', colours.draft.bg);
      await expect(draft).toHaveCSS('color', colours.draft.text);
      const published = list(page).getByText('Published', { exact: true }).first();
      await expect(published).toHaveCSS('background-color', colours.published.bg);
      await expect(published).toHaveCSS('color', colours.published.text);
    });

    test('the form button, its border and the muted labels use the theme colours', async ({ page }) => {
      await page.goto('/');
      const main = page.getByRole('main');

      const button = main.getByRole('button', { name: 'Show' });
      await expect(button).toHaveCSS('background-color', colours.button.bg);
      await expect(button).toHaveCSS('color', colours.button.text);
      await expect(button).toHaveCSS('border-top-color', colours.button.bg);
      await expect(main.getByText('Sort by', { exact: true })).toHaveCSS('color', colours.muted);

      const select = main.getByLabel('Status');
      await expect(select).toHaveCSS('background-color', colours.background);
      await expect(select).toHaveCSS('color', colours.text);
      await expect(select).toHaveCSS('border-top-color', colours.border);
    });

    test('a link focused from the keyboard has a 2 px outline in the link colour', async ({ page }) => {
      await page.goto('/');
      await page.keyboard.press('Tab');

      const focused = page.getByRole('link', { name: 'Mandrii Studio' });
      await expect(focused).toBeFocused();
      await expect(focused).toHaveCSS('outline-style', 'solid');
      await expect(focused).toHaveCSS('outline-width', '2px');
      await expect(focused).toHaveCSS('outline-color', colours.link);
    });
  });
}

test('text uses the system UI font first, as before the move to Tailwind', async ({ page }) => {
  await page.goto('/');

  const family = await page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.split(',')[0]?.trim()).toBe('system-ui');
});

test('native controls and scrollbars may follow the theme (color-scheme)', async ({ page }) => {
  await page.goto('/');

  const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  expect(scheme).toBe('light dark');
});

test("touch devices show the browser's tap highlight on links and buttons", async ({ page }) => {
  await page.goto('/');

  const highlight = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('-webkit-tap-highlight-color'),
  );
  expect(highlight).not.toBe('rgba(0, 0, 0, 0)');
});

test('the post list shows no bullets', async ({ page }) => {
  await page.goto('/');

  await expect(list(page)).toHaveCSS('list-style-type', 'none');
  await expect(list(page).locator('> li').first()).toHaveCSS('list-style-type', 'none');
});

test('at 1280 px the page content is 960 px wide and centred', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  const box = await page.getByRole('main').boundingBox();
  expect(box?.width).toBe(960);
  expect(box?.x).toBe(160);
});
