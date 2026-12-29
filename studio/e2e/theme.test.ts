import { expect, test, type Page } from '@playwright/test';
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
