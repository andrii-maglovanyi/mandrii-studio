import type { Page } from '@playwright/test';

/** The active tag's slug, in the "Tag: <slug> Remove tag" line. */
export function activeTag(page: Page) {
  return page.getByRole('main').locator('p', { hasText: 'Remove tag' }).locator('code');
}
