import { expect, type Page } from '@playwright/test';
import { test } from './test.ts';
import { servers } from '../playwright.config.ts';
import { backgroundOf, contrast } from './colours.ts';
import { themeSetups, chooseTheme } from './theme-setups.ts';

// The New post button (specs/studio-site "New post button", add-studio-post-editor
// design.md §12): the primary button at the end of the heading row on a laptop, a 44 px
// orange "+" before the Theme button on a phone.

function headingRow(page: Page) {
  return page.getByRole('heading', { level: 1, name: 'Posts' }).locator('xpath=..');
}

function newPost(page: Page) {
  return headingRow(page).getByRole('link', { name: 'New post' }).filter({ visible: true });
}

for (const setup of themeSetups) {
  test(`at 1280 px, ${setup.name}: New post ends the heading row with readable text`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: setup.system });
    if (setup.chosen !== undefined) await chooseTheme(context, setup.chosen);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    const button = newPost(page);
    await expect(button).toHaveText('New post');
    await expect(button).toHaveAttribute('href', '/posts/new');
    const row = await headingRow(page).boundingBox();
    const box = await button.boundingBox();
    expect(Math.round(box!.x + box!.width)).toBe(Math.round(row!.x + row!.width));
    const colour = await button.evaluate((el) => getComputedStyle(el).color);
    const background = await backgroundOf(button);
    expect(contrast(colour, background), `${colour} on ${background}`).toBeGreaterThanOrEqual(4.5);
  });
}

test('on a phone, New post is a 44 px "+" before the Theme button, and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto('/');

  const button = newPost(page);
  await expect(button).toHaveAttribute('href', '/posts/new');
  await expect(button).toHaveText('');
  await expect(button.locator('svg')).toHaveCount(1);
  const box = await button.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  const theme = await headingRow(page).getByRole('button', { name: /^Theme/ }).filter({ visible: true }).boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(theme!.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

test('an empty list still offers New post', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${servers.empty}/`);

  await expect(newPost(page)).toBeVisible();
});

test('following New post opens the new post editor', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  await newPost(page).click();

  await expect(page).toHaveURL(/\/posts\/new$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New post');
});
