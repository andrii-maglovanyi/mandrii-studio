import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { posts } from './fixtures.ts';
import { chooseTheme } from './theme-setups.ts';
import { openList } from './list-page.ts';

// The Account menu (add-owner-login specs/studio-site "Account menu", "Where the Account menu
// is", design.md §10): a "Theme" group of System, Light and Dark, kept in the `theme` cookie
// (add-studio-theme-toggle), then "Sign out".

const laptop = { width: 1280, height: 800 };

/** The Account button the owner can see at this width. */
function accountButton(page: Page) {
  return page.getByRole('button', { name: 'Account' }).filter({ visible: true });
}

/** The menu's theme choices, in the "Theme" group. */
function themeChoices(page: Page) {
  return page.getByRole('menu').getByRole('group', { name: 'Theme' }).getByRole('menuitemradio');
}

/** Opens the menu and checks which choice is checked, then closes it again. */
async function expectChecked(page: Page, choice: 'System' | 'Light' | 'Dark') {
  // A pick closes the menu with a short animation; open it again only once it is gone.
  await expect(page.getByRole('menu')).toBeHidden();
  await accountButton(page).click();
  await expect(page.getByRole('menuitemradio', { name: choice })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
}

test.describe('on a laptop', () => {
  test.use({ viewport: laptop });

  test('the rail’s foot has an "Account" button with a person icon, outside the Studio navigation', async ({ page }) => {
    await openList(page);

    const button = accountButton(page);
    await expect(button).toHaveCount(1);
    await expect(button).toHaveAccessibleName('Account');
    await expect(button).toHaveText('Account');
    await expect(button.locator('svg.lucide-circle-user')).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Studio' }).getByRole('button')).toHaveCount(0);
    const box = await button.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(laptop.height - 60);
  });

  test('its menu has the "Theme" group, System checked, then a separator and "Sign out"', async ({ page }) => {
    await openList(page);
    await accountButton(page).click();

    const menu = page.getByRole('menu');
    const choices = themeChoices(page);
    await expect(choices).toHaveText(['System', 'Light', 'Dark']);
    await expect(choices.nth(0)).toHaveAttribute('aria-checked', 'true');
    await expect(choices.nth(1)).toHaveAttribute('aria-checked', 'false');
    await expect(choices.nth(2)).toHaveAttribute('aria-checked', 'false');
    await expect(menu.getByRole('separator')).toHaveCount(1);
    const signOut = menu.getByRole('menuitem', { name: 'Sign out' });
    await expect(signOut).toBeVisible();
    const dark = await choices.nth(2).boundingBox();
    const separator = await menu.getByRole('separator').boundingBox();
    const out = await signOut.boundingBox();
    expect(separator?.y ?? 0).toBeGreaterThan(dark?.y ?? 0);
    expect(out?.y ?? 0).toBeGreaterThan(separator?.y ?? 0);
  });

  test('with Dark chosen, the menu has Dark checked and the button is still "Account"', async ({ page, context }) => {
    await chooseTheme(context, 'dark');
    await openList(page);

    await expect(accountButton(page)).toHaveAccessibleName('Account');
    await accountButton(page).click();
    await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'false');
  });

  test('the editor has the button at the rail’s foot too', async ({ page }) => {
    await page.goto(`${servers.actions}/posts/${posts.plans.id}`);
    await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible();

    await expect(accountButton(page)).toHaveCount(1);
    expect(await accountButton(page).evaluate((el) => el.closest('main') === null)).toBe(true);
  });
});

const darkPage = 'rgb(24, 24, 27)';
const lightPage = 'rgb(255, 255, 255)';

async function pick(page: Page, choice: 'System' | 'Light' | 'Dark') {
  await accountButton(page).click();
  await page.getByRole('menuitemradio', { name: choice }).click();
}

async function themeCookie(context: BrowserContext) {
  return (await context.cookies()).find(({ name }) => name === 'theme');
}

test.describe('picking a theme on a light system', () => {
  test.use({ viewport: laptop, colorScheme: 'light' });

  test('Dark applies at once, sends no request to the studio, and reopening shows Dark checked', async ({ page }) => {
    await openList(page);
    // Prefetches and the page's own requests are done before the pick.
    await page.waitForLoadState('networkidle');
    const studio = new URL(page.url()).origin;
    const requests: string[] = [];
    page.on('request', (req) => {
      if (new URL(req.url()).origin === studio) requests.push(`${req.resourceType()} ${req.method()} ${req.url()}`);
    });

    await pick(page, 'Dark');

    await expect(page.locator('body')).toHaveCSS('background-color', darkPage);
    await expect(page.getByRole('menu')).toBeHidden();
    // The page's own request after the pick: requests arrive in order, so any the pick
    // started (a fetch, a refresh) are recorded before this one.
    await page.evaluate(() => fetch('/theme-test-sentinel'));
    expect(requests.slice(0, -1)).toEqual([]);
    expect(requests.at(-1)).toContain('/theme-test-sentinel');
    await expectChecked(page, 'Dark');
  });

  test('the cookie keeps Dark for a year on the whole studio, not Secure over HTTP', async ({ page, context }) => {
    await openList(page);
    await pick(page, 'Dark');

    await expect.poll(async () => (await themeCookie(context))?.value).toBe('dark');
    const cookie = await themeCookie(context);
    expect(cookie).toMatchObject({ path: '/', sameSite: 'Lax', secure: false, httpOnly: false });
    const days = ((cookie?.expires ?? 0) - Date.now() / 1000) / 86_400;
    expect(days).toBeGreaterThan(364);
    expect(days).toBeLessThan(366);
  });

  test('Light picked on a dark system stays light after a reload', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openList(page);
    await expect(page.locator('body')).toHaveCSS('background-color', darkPage);

    await pick(page, 'Light');
    await expect(page.locator('body')).toHaveCSS('background-color', lightPage);
    await page.reload();

    await expect(page.locator('body')).toHaveCSS('background-color', lightPage);
    await expectChecked(page, 'Light');
  });

  test('System deletes the cookie and follows the system again', async ({ page, context }) => {
    await chooseTheme(context, 'dark');
    await openList(page);
    await expect(page.locator('body')).toHaveCSS('background-color', darkPage);

    await pick(page, 'System');

    await expect(page.locator('body')).toHaveCSS('background-color', lightPage);
    await expect.poll(() => themeCookie(context)).toBeUndefined();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    await expectChecked(page, 'System');
  });

  test('Escape closes the menu, returns focus to its button and changes nothing', async ({ page, context }) => {
    await openList(page);
    await accountButton(page).click();
    await expect(page.getByRole('menu')).toBeVisible();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');

    await expect(page.getByRole('menu')).toBeHidden();
    await expect(accountButton(page)).toBeFocused();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    expect(await themeCookie(context)).toBeUndefined();
  });
});

const phone = { width: 375, height: 812 };

/** Every item in the open menu is at least 44 px tall. */
async function expectTallItems(page: Page) {
  // all() doesn't wait: without this an unopened menu would pass with no items.
  await expect(page.getByRole('menuitemradio')).toHaveCount(3);
  const items = [...(await page.getByRole('menuitemradio').all()), page.getByRole('menuitem', { name: 'Sign out' })];
  for (const item of items) {
    const box = await item.boundingBox();
    expect(box?.height ?? 0, await item.innerText()).toBeGreaterThanOrEqual(44);
  }
}

test.describe('on a phone', () => {
  // The menu zooms in from 95% for 100 ms, and a bounding box includes that transform.
  test.use({ viewport: phone, colorScheme: 'light', reducedMotion: 'reduce' });

  test('a 44 px "Account" button with a person icon ends the heading’s row', async ({ page }) => {
    await openList(page);

    const button = accountButton(page);
    await expect(button).toHaveCount(1);
    await expect(button.locator('svg.lucide-circle-user')).toHaveCount(1);
    const box = await button.boundingBox();
    const heading = await page.getByRole('heading', { level: 1, name: 'Posts' }).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    // In the heading's row, at its end: the button's middle is level with the heading's.
    const middle = (b: typeof box) => (b?.y ?? 0) + (b?.height ?? 0) / 2;
    expect(Math.abs(middle(box) - middle(heading))).toBeLessThan(8);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeGreaterThan(phone.width - 24);
  });

  test('the menu’s System item keeps its monitor icon', async ({ page }) => {
    await openList(page);
    await accountButton(page).click();

    await expect(page.getByRole('menuitemradio', { name: 'System' }).locator('svg.lucide-monitor')).toHaveCount(1);
  });

  test('the button leaves the page where it was: the title row is as tall as the heading', async ({ page }) => {
    await openList(page);

    const heading = page.getByRole('heading', { level: 1, name: 'Posts' });
    const row = await heading.locator('xpath=..').boundingBox();
    expect(row?.height).toBe((await heading.boundingBox())?.height);
  });

  test('its items, Sign out included, are 44 px tall, and picking Dark applies it', async ({ page }) => {
    await openList(page);
    await accountButton(page).click();

    await expectTallItems(page);
    await page.getByRole('menuitemradio', { name: 'Dark' }).click();

    await expect(page.locator('body')).toHaveCSS('background-color', darkPage);
  });

  test('the 404 page and the error page have the button too', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(accountButton(page)).toHaveCount(1);

    await page.goto(`${servers.unreachable}/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("The posts couldn't be loaded");
    await expect(accountButton(page)).toHaveCount(1);
  });

  test('the phone editor has none', async ({ page }) => {
    await page.goto(`${servers.actions}/posts/${posts.plans.id}`);
    await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible();

    await expect(accountButton(page)).toHaveCount(0);
  });
});

for (const [width, place] of [
  [1023, 'the title row'],
  [1024, 'the rail'],
  [1280, 'the rail'],
] as const) {
  test(`at ${String(width)} px exactly one Account button shows, in ${place}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openList(page);

    await expect(accountButton(page)).toHaveCount(1);
    const inMain = await accountButton(page).evaluate((el) => el.closest('main') !== null);
    expect(inMain).toBe(place === 'the title row');
  });
}

test('a pick on the rail shows in the title-row menu at 375 px', async ({ page }) => {
  await page.setViewportSize(laptop);
  await openList(page);
  await pick(page, 'Dark');

  await page.setViewportSize(phone);

  await expect(accountButton(page).evaluate((el) => el.closest('main') !== null)).resolves.toBe(true);
  await expectChecked(page, 'Dark');
});

test.describe('on a touch screen 1024 px and wider', () => {
  test.use({ viewport: laptop, hasTouch: true, reducedMotion: 'reduce' });

  test('the rail menu’s items are 44 px tall', async ({ page }) => {
    await openList(page);
    await accountButton(page).click();

    await expectTallItems(page);
  });
});

// A row action refreshes the page from the server (upgrade-studio-post-list design.md §6),
// which renders the layout again with the cookie as it is then.
test.describe('after a row action refreshes the page', () => {
  test.use({ baseURL: servers.actions, viewport: laptop, colorScheme: 'light' });
  test.beforeEach(async ({ request }) => {
    await request.post(`${fakeApi}/actions/__reset`);
  });

  async function publishPlans(page: Page) {
    await page.getByRole('button', { name: 'Actions for Plans' }).filter({ visible: true }).click();
    await page.getByRole('menuitem', { name: 'Publish' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByRole('region', { name: 'Notifications' })).toContainText('Published "Plans".');
  }

  test('a theme picked in another tab: the menu matches the colours the page now has', async ({ page, context }) => {
    await openList(page);
    // As if picked in another tab: only the cookie changes.
    await chooseTheme(context, 'dark');

    await publishPlans(page);

    await expect(page.locator('body')).toHaveCSS('background-color', darkPage);
    await expectChecked(page, 'Dark');
  });
});
