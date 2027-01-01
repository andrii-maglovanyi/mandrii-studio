import { expect, test, type Locator, type Page } from '@playwright/test';
import { servers } from '../playwright.config.ts';
import { chooseTheme, themeSetups } from './theme-setups.ts';
import { openList } from './list-page.ts';

const light = {
  background: 'rgb(255, 255, 255)',
  text: 'rgb(30, 41, 59)',
  border: 'rgb(226, 232, 240)',
  link: 'rgb(194, 65, 12)',
  muted: 'rgb(93, 107, 127)',
  rail: 'rgb(248, 250, 252)',
  fill: 'rgb(241, 245, 249)',
  button: { bg: 'rgb(194, 65, 12)', text: 'rgb(255, 255, 255)' },
  draft: { bg: 'rgb(255, 247, 230)', text: 'rgb(107, 74, 0)' },
  published: { bg: 'rgb(233, 247, 238)', text: 'rgb(29, 91, 44)' },
};
// Dark neutrals are Tailwind's zinc: grey with only a trace of cool.
const dark = {
  background: 'rgb(24, 24, 27)',
  text: 'rgb(228, 228, 231)',
  border: 'rgb(63, 63, 70)',
  link: 'rgb(251, 146, 60)',
  muted: 'rgb(161, 161, 170)',
  rail: 'rgb(15, 15, 17)',
  fill: 'rgb(39, 39, 42)',
  button: { bg: 'rgb(251, 146, 60)', text: 'rgb(24, 24, 27)' },
  draft: { bg: 'rgb(51, 41, 15)', text: 'rgb(245, 213, 138)' },
  published: { bg: 'rgb(17, 48, 29)', text: 'rgb(168, 220, 181)' },
};

async function expectAtLeast44Tall(target: Locator, name: string) {
  const box = await target.boundingBox();
  expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
}

function table(page: Page) {
  return page.getByRole('main').getByRole('table');
}

test.describe('at 375 CSS pixels wide', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('every link and control in the list is at least 44 px tall', async ({ page }) => {
    await page.goto('/?status=draft&tag=go');
    const main = page.getByRole('main');

    await expectAtLeast44Tall(main.getByRole('link', { name: 'Remove tag' }), 'Remove tag');
    await expectAtLeast44Tall(main.getByRole('link', { name: 'Next page' }), 'Next page');
    await expectAtLeast44Tall(main.getByRole('button', { name: /^Sort:/ }), 'sort button');
    for (const link of await main.getByRole('navigation', { name: 'Status' }).getByRole('link').all()) {
      await expectAtLeast44Tall(link, 'status tab');
    }

    await page.goto('/?cursor=end');
    await expectAtLeast44Tall(main.getByRole('link', { name: 'First page' }), 'First page');

    await page.goto('/?status=archived');
    await expectAtLeast44Tall(main.getByRole('link', { name: 'Show all posts' }), 'message link');
  });
});

const palettes = { light, dark };

for (const { name, system, chosen, shows } of themeSetups) {
  const colours = palettes[shows];
  test.describe(name, () => {
    test.use({ colorScheme: system });
    test.beforeEach(async ({ context }) => {
      if (chosen !== undefined) await chooseTheme(context, chosen);
    });

    test('native controls and scrollbars follow the choice (color-scheme)', async ({ page }) => {
      await openList(page);

      const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
      expect(scheme).toBe(chosen ?? 'light dark');
    });

    test('the page, links and status words use the theme colours', async ({ page }) => {
      await openList(page, '/?status=draft&tag=go');

      await expect(page.locator('body')).toHaveCSS('background-color', colours.background);
      const link = page.getByRole('main').getByRole('link', { name: 'Next page' });
      await expect(link).toHaveCSS('color', colours.link);
      await expect(link).toHaveCSS('text-decoration-line', 'underline');

      await openList(page);
      const draft = table(page).locator('tbody').getByText('Draft', { exact: true }).first();
      await expect(draft).toHaveCSS('background-color', colours.draft.bg);
      await expect(draft).toHaveCSS('color', colours.draft.text);
      const published = table(page).locator('tbody').getByText('Published', { exact: true }).first();
      await expect(published).toHaveCSS('background-color', colours.published.bg);
      await expect(published).toHaveCSS('color', colours.published.text);
    });

    test('at 1280 px the rail, the current status fill and the hairlines use the theme neutrals', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openList(page);

      const rail = page.getByRole('navigation', { name: 'Studio' }).locator('xpath=ancestor::div[contains(@class, "bg-rail")][1]');
      await expect(rail).toHaveCSS('background-color', colours.rail);
      await expect(rail).toHaveCSS('border-right-color', colours.border);
      const current = page.locator('aside a[aria-current="page"]');
      await expect(current).toHaveCSS('background-color', colours.fill);
    });

    // polish-studio-list design.md §3: no header band, no row dividers, a rounded hover fill.
    test('the table header is muted labels over one hairline, and rows have no dividers', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openList(page);
      const title = table(page).locator('thead th').first();

      await expect(title).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(title).toHaveCSS('color', colours.muted);
      await expect(title).toHaveCSS('border-bottom-width', '1px');
      await expect(title).toHaveCSS('border-bottom-color', colours.border);
      for (const cell of await table(page).locator('tbody tr').first().locator('td').all()) {
        await expect(cell).toHaveCSS('border-bottom-width', '0px');
      }
    });

    test('the hovered row, and a row with its menu open, take the fill with rounded ends', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openList(page);
      const rows = table(page).locator('tbody tr');
      const hovered = rows.nth(1).locator('td');

      await rows.nth(1).hover();
      await expect(hovered.first()).toHaveCSS('background-color', colours.fill);
      await expect(hovered.nth(2)).toHaveCSS('background-color', colours.fill);
      await expect(hovered.last()).toHaveCSS('background-color', colours.fill);
      await expect(hovered.first()).toHaveCSS('border-top-left-radius', '10px');
      await expect(hovered.first()).toHaveCSS('border-bottom-left-radius', '10px');
      await expect(hovered.last()).toHaveCSS('border-top-right-radius', '10px');
      await expect(hovered.last()).toHaveCSS('border-bottom-right-radius', '10px');
      // Cells keep a computed radius in a collapsed table but don't paint it: the corners
      // round only with separate borders.
      await expect(table(page)).toHaveCSS('border-collapse', 'separate');
      await expect(rows.nth(0).locator('td').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

      await rows.nth(2).getByRole('button', { name: /^Actions for/ }).click();
      await page.mouse.move(5, 5);
      await expect(rows.nth(2).locator('td').first()).toHaveCSS('background-color', colours.fill);
    });

    test('the current status tab is underlined in bright orange, the others muted', async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.goto('/?status=draft');
      const tabs = page.getByRole('navigation', { name: 'Status' });

      const current = tabs.getByRole('link', { name: /^Drafts/ });
      await expect(current).toHaveCSS('color', colours.text);
      await expect(current).toHaveCSS('border-bottom-color', 'rgb(234, 88, 12)');
      await expect(tabs.getByRole('link', { name: /^All/ })).toHaveCSS('color', colours.muted);
    });

    test('a link focused from the keyboard has a 2 px outline in the link colour', async ({ page }) => {
      await openList(page);
      await page.keyboard.press('Tab');

      // The rail's Posts link comes first.
      const focused = page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Posts' });
      await expect(focused).toBeFocused();
      await expect(focused).toHaveCSS('outline-style', 'solid');
      await expect(focused).toHaveCSS('outline-width', '2px');
      await expect(focused).toHaveCSS('outline-color', colours.link);
    });
  });
}

test('text uses the system UI font first, as before the move to Tailwind', async ({ page }) => {
  await openList(page);

  const family = await page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.split(',')[0]?.trim()).toBe('system-ui');
});

test.describe('the chosen theme without JavaScript', () => {
  test.use({ javaScriptEnabled: false, colorScheme: 'light' });

  test('Dark chosen on a light system: dark colours and color-scheme from the HTML alone', async ({ page, context }) => {
    await chooseTheme(context, 'dark');
    await openList(page);

    await expect(page.locator('body')).toHaveCSS('background-color', dark.background);
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCSS('color', dark.text);
    const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    expect(scheme).toBe('dark');
  });
});

test.describe('Dark chosen on a light system, other pages', () => {
  test.use({ colorScheme: 'light' });
  test.beforeEach(async ({ context }) => {
    await chooseTheme(context, 'dark');
  });

  test('the 404 page is dark', async ({ page }) => {
    const res = await page.goto('/no-such-page');

    expect(res?.status()).toBe(404);
    await expect(page.locator('body')).toHaveCSS('background-color', dark.background);
    await expect(page.getByRole('link', { name: 'Back to posts' })).toHaveCSS('color', dark.link);
  });

  test('the error page is dark', async ({ page }) => {
    const res = await page.goto(`${servers.unreachable}/`);

    expect(res?.status()).toBe(500);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("The posts couldn't be loaded");
    await expect(page.locator('body')).toHaveCSS('background-color', dark.background);
  });
});

test.describe('an unknown theme cookie on a dark system', () => {
  test.use({ colorScheme: 'dark' });

  test('counts as System: dark colours, color-scheme light dark', async ({ page, context }) => {
    await chooseTheme(context, 'blue');
    await openList(page);

    await expect(page.locator('body')).toHaveCSS('background-color', dark.background);
    const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    expect(scheme).toBe('light dark');
    await page.getByRole('button', { name: 'Account' }).filter({ visible: true }).click();
    await expect(page.getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('a system setting change while the page is open', () => {
  test.use({ colorScheme: 'light' });

  test('System: the page turns dark at once, without a reload', async ({ page }) => {
    await openList(page);
    await expect(page.locator('body')).toHaveCSS('background-color', light.background);
    // A reload would drop this.
    await page.evaluate(() => {
      document.documentElement.dataset.probe = 'kept';
    });

    await page.emulateMedia({ colorScheme: 'dark' });

    await expect(page.locator('body')).toHaveCSS('background-color', dark.background);
    expect(await page.evaluate(() => document.documentElement.dataset.probe)).toBe('kept');
  });

  test('Light chosen: the page stays light', async ({ page, context }) => {
    await chooseTheme(context, 'light');
    await openList(page);
    await expect(page.locator('body')).toHaveCSS('background-color', light.background);

    await page.emulateMedia({ colorScheme: 'dark' });

    // getComputedStyle reflects the new media at once, so a dark rule would show here now.
    expect(await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(light.background);
  });
});

test("touch devices show the browser's tap highlight on links and buttons", async ({ page }) => {
  await openList(page);

  const highlight = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('-webkit-tap-highlight-color'),
  );
  expect(highlight).not.toBe('rgba(0, 0, 0, 0)');
});

test('the phone list shows no bullets', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openList(page);
  const list = page.getByRole('main').getByRole('list', { name: 'Posts' });

  await expect(list).toHaveCSS('list-style-type', 'none');
  await expect(list.locator('> li').first()).toHaveCSS('list-style-type', 'none');
});

test('a hovered first row stays at least 4 px clear of the header hairline', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openList(page);
  const firstRow = table(page).locator('tbody tr').first();

  await firstRow.hover();

  const header = await table(page).locator('thead th').first().boundingBox();
  const cell = await firstRow.locator('td').first().boundingBox();
  expect((cell?.y ?? 0) - ((header?.y ?? 0) + (header?.height ?? 0))).toBeGreaterThanOrEqual(4);
});

test('at 1280 px the page content starts after the 76 px rail and the 240 px status panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openList(page);

  const box = await page.getByRole('main').boundingBox();
  expect(box?.x).toBe(316);
  expect(box?.width).toBe(964);
});
