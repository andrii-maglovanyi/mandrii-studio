import type { Page } from '@playwright/test';

/** The active tag's slug, in the toolbar's "Tag: <slug>" chip. */
export function activeTag(page: Page) {
  return page.getByRole('main').getByRole('group', { name: 'Tag filter' }).locator('b');
}
