import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { servers } from '../playwright.config.ts';
import { chooseTheme } from './theme-setups.ts';

// The Theme menu (add-studio-theme-toggle): System, Light or Dark, kept in the `theme` cookie.

const laptop = { width: 1280, height: 800 };

/** The Theme button the owner can see at this width. */
function themeButton(page: Page) {
  return page.getByRole('button', { name: /^Theme: / }).filter({ visible: true });
}

test.describe('on a laptop', () => {
  test.use({ viewport: laptop });

  test('the rail’s foot has a "Theme" button named "Theme: System", outside the Studio navigation', async ({ page }) => {
    await page.goto('/');

    const button = themeButton(page);
    await expect(button).toHaveCount(1);
    await expect(button).toHaveAccessibleName('Theme: System');
    await expect(button).toHaveText('Theme');
    await expect(page.getByRole('navigation', { name: 'Studio' }).getByRole('button')).toHaveCount(0);
    const box = await button.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(laptop.height - 60);
  });

  test('its menu lists System, Light and Dark, with System checked', async ({ page }) => {
    await page.goto('/');
    await themeButton(page).click();

    const menu = page.getByRole('menu');
    await expect(menu.getByText('Theme', { exact: true })).toBeVisible();
    const choices = menu.getByRole('menuitemradio');
    await expect(choices).toHaveText(['System', 'Light', 'Dark']);
    await expect(choices.nth(0)).toHaveAttribute('aria-checked', 'true');
    await expect(choices.nth(1)).toHaveAttribute('aria-checked', 'false');
    await expect(choices.nth(2)).toHaveAttribute('aria-checked', 'false');
  });

  test('with Dark chosen, the button is "Theme: Dark" and the menu has Dark checked', async ({ page, context }) => {
    await chooseTheme(context, 'dark');
    await page.goto('/');

    await expect(themeButton(page)).toHaveAccessibleName('Theme: Dark');
    await themeButton(page).click();
    await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'false');
  });
});

const darkPage = 'rgb(24, 24, 27)';
const lightPage = 'rgb(255, 255, 255)';

async function pick(page: Page, choice: 'System' | 'Light' | 'Dark') {
  await themeButton(page).click();
  await page.getByRole('menuitemradio', { name: choice }).click();
}

async function themeCookie(context: BrowserContext) {
  return (await context.cookies()).find(({ name }) => name === 'theme');
}

test.describe('picking a theme on a light system', () => {
  test.use({ viewport: laptop, colorScheme: 'light' });

  test('Dark applies at once and sends no request to the studio', async ({ page }) => {
    await page.goto('/');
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
    await expect(themeButton(page)).toHaveAccessibleName('Theme: Dark');
    // The page's own request after the pick: requests arrive in order, so any the pick
    // started (a fetch, a refresh) are recorded before this one.
    await page.evaluate(() => fetch('/theme-test-sentinel'));
    expect(requests.slice(0, -1)).toEqual([]);
    expect(requests.at(-1)).toContain('/theme-test-sentinel');
  });

  test('the cookie keeps Dark for a year on the whole studio, not Secure over HTTP', async ({ page, context }) => {
    await page.goto('/');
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
    await page.goto('/');
    await expect(page.locator('body')).toHaveCSS('background-color', darkPage);

    await pick(page, 'Light');
    await expect(page.locator('body')).toHaveCSS('background-color', lightPage);
    await page.reload();

    await expect(page.locator('body')).toHaveCSS('background-color', lightPage);
    await expect(themeButton(page)).toHaveAccessibleName('Theme: Light');
  });

  test('System deletes the cookie and follows the system again', async ({ page, context }) => {
    await chooseTheme(context, 'dark');
    await page.goto('/');
    await expect(page.locator('body')).toHaveCSS('background-color', darkPage);

    await pick(page, 'System');

    await expect(page.locator('body')).toHaveCSS('background-color', lightPage);
    await expect(themeButton(page)).toHaveAccessibleName('Theme: System');
    await expect.poll(() => themeCookie(context)).toBeUndefined();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  });

  test('Escape closes the menu, returns focus to its button and changes nothing', async ({ page, context }) => {
    await page.goto('/');
    await themeButton(page).click();
    await expect(page.getByRole('menu')).toBeVisible();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');

    await expect(page.getByRole('menu')).toBeHidden();
    await expect(themeButton(page)).toBeFocused();
    await expect(themeButton(page)).toHaveAccessibleName('Theme: System');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    expect(await themeCookie(context)).toBeUndefined();
  });
});

const phone = { width: 375, height: 812 };

test.describe('on a phone', () => {
  test.use({ viewport: phone, colorScheme: 'light' });

  test('a 44 px "Theme: System" button ends the heading’s row', async ({ page }) => {
    await page.goto('/');

    const button = themeButton(page);
    await expect(button).toHaveCount(1);
    await expect(button).toHaveAccessibleName('Theme: System');
    const box = await button.boundingBox();
    const heading = await page.getByRole('heading', { level: 1, name: 'Posts' }).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    // In the heading's row, at its end: the button's middle is level with the heading's.
    const middle = (b: typeof box) => (b?.y ?? 0) + (b?.height ?? 0) / 2;
    expect(Math.abs(middle(box) - middle(heading))).toBeLessThan(8);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeGreaterThan(phone.width - 24);
  });

  // The discoverability check (task 3.2) read a bare monitor as "desktop view": for System the
  // button shows a sun and moon, which reads as the theme; the menu item keeps the monitor.
  test('for System the button shows a sun and moon, and the menu’s System item a monitor', async ({ page }) => {
    await page.goto('/');

    await expect(themeButton(page).locator('svg')).toHaveClass(/\blucide-sun-moon\b/);
    await themeButton(page).click();
    await expect(page.getByRole('menuitemradio', { name: 'System' }).locator('svg.lucide-monitor')).toHaveCount(1);
  });

  test('the button leaves the page where it was: the title row is as tall as the heading', async ({ page }) => {
    await page.goto('/');

    const heading = page.getByRole('heading', { level: 1, name: 'Posts' });
    const row = await heading.locator('xpath=..').boundingBox();
    expect(row?.height).toBe((await heading.boundingBox())?.height);
  });

  test('its choices are 44 px tall, and picking Dark updates the button', async ({ page }) => {
    await page.goto('/');
    await themeButton(page).click();

    for (const choice of await page.getByRole('menuitemradio').all()) {
      const box = await choice.boundingBox();
      expect(box?.height ?? 0, await choice.innerText()).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole('menuitemradio', { name: 'Dark' }).click();

    await expect(themeButton(page)).toHaveAccessibleName('Theme: Dark');
    await expect(page.locator('body')).toHaveCSS('background-color', darkPage);
  });

  test('the 404 page and the error page have the button too', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(themeButton(page)).toHaveAccessibleName('Theme: System');

    await page.goto(`${servers.unreachable}/`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("The posts couldn't be loaded");
    await expect(themeButton(page)).toHaveAccessibleName('Theme: System');
  });
});

for (const [width, place] of [
  [1023, 'the title row'],
  [1024, 'the rail'],
  [1280, 'the rail'],
] as const) {
  test(`at ${String(width)} px exactly one Theme button shows, in ${place}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');

    await expect(themeButton(page)).toHaveCount(1);
    const inMain = await themeButton(page).evaluate((el) => el.closest('main') !== null);
    expect(inMain).toBe(place === 'the title row');
  });
}
