import { expect } from '@playwright/test';
import { test } from './test.ts';

// Relative dates, with the exact London time in the accessible text and on hover
// (upgrade-studio-post-list design.md §8).

function dateCell(page: import('@playwright/test').Page, row = 0) {
  return page.locator('main tbody tr').nth(row).locator('td').nth(2);
}

test('a draft updated two hours ago says so', async ({ page }) => {
  await page.goto('/?tag=recent');

  await expect(dateCell(page).locator('time')).toHaveText(/^2 hours ago/);
});

test('the exact London time is in the accessible text and on hover, in winter', async ({ page }) => {
  await page.goto('/?tag=winter');
  const time = dateCell(page).locator('time');

  await expect(time).toHaveAttribute('title', '27 Dec 2026, 23:30');
  expect(await time.evaluate((el) => el.textContent)).toContain('27 Dec 2026, 23:30');
  await expect(time.getByText('27 Dec 2026, 23:30')).toHaveCSS('position', 'absolute');
});

test('the exact London time in summer is the next day', async ({ page }) => {
  await page.goto('/?tag=summer');
  const time = dateCell(page).locator('time');

  await expect(time).toHaveAttribute('title', '1 Jul 2026, 00:30');
  expect(await time.evaluate((el) => el.textContent)).toContain('1 Jul 2026, 00:30');
});

test('the page renders without a hydration error', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?tag=recent');
  await page.waitForLoadState('networkidle');

  expect(errors).toEqual([]);
});
