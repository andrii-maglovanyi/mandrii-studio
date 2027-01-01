import { expect, type Page } from '@playwright/test';

/**
 * Opens a list address and checks the list itself rendered: its heading and at least one
 * post's title link (add-owner-login design.md §14). Tests that only look at the rail, the
 * Account button or the colours would otherwise also pass on the error page or on sign-in.
 */
export async function openList(page: Page, url = '/') {
  const response = await page.goto(url);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Posts');
  const titles = page.getByRole('main').locator('a[href^="/posts/"]:not([href="/posts/new"])').filter({ visible: true });
  await expect(titles.first()).toBeVisible();
  return response;
}
