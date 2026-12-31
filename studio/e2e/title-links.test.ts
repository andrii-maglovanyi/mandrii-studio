import { expect } from '@playwright/test';
import { test } from './test.ts';
import { fakeApi } from '../playwright.config.ts';
import { paintedRing } from './focus-ring.ts';

// Following a title opens the post's editor (specs/studio-site "The post list links every post").
test.use({ server: 'actions' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

for (const [name, viewport] of [
  ['a laptop', { width: 1280, height: 800 }],
  ['a phone', { width: 375, height: 760 }],
] as const) {
  test(`on ${name}, following Hello opens its editor`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');

    await page.getByRole('link', { name: 'Hello', exact: true }).filter({ visible: true }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit post');
    await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Hello');
  });
}

test('a title link shows a whole focus ring, and is underlined only on hover', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const title = page.getByRole('link', { name: 'Hello', exact: true }).filter({ visible: true });

  await expect(title).toHaveCSS('text-decoration-line', 'none');
  await title.hover();
  await expect(title).toHaveCSS('text-decoration-line', 'underline');

  await title.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(title).toBeFocused();
  const sides = await paintedRing(page, title);
  for (const [side, pixels] of Object.entries(sides)) expect(pixels, `${side} edge of the focus ring`).toBeGreaterThan(8);
});
