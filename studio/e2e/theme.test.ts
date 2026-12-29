import { expect, test, type BrowserContext, type Page } from '@playwright/test';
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
