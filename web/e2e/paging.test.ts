import { expect, test } from '@playwright/test';
import { fakeApiPort } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

async function recordedRequests(): Promise<RecordedRequest[]> {
  const res = await fetch(`http://127.0.0.1:${fakeApiPort}/__requests`);
  return (await res.json()) as RecordedRequest[];
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('"Older posts" leads to the next page from the API', async ({ page }) => {
    await page.goto('/');
    const olderPosts = page.getByRole('link', { name: 'Older posts' });
    await expect(olderPosts).toHaveAttribute('href', '/?cursor=page-2');
    await olderPosts.click();

    await expect(page).toHaveURL('/?cursor=page-2');
    await expect(page.locator('main article')).toHaveCount(1);
    await expect(page.locator('main article')).toContainText('Older post');
  });

  test('a cursor with +, / and = reaches the API unchanged', async ({ page }) => {
    await page.goto('/?cursor=page-2');
    const olderPosts = page.getByRole('link', { name: 'Older posts' });
    await expect(olderPosts).toHaveAttribute('href', `/?cursor=${encodeURIComponent('page+3/=')}`);
    await olderPosts.click();

    await expect(page.locator('main article')).toContainText('Oldest post');
    const cursors = (await recordedRequests())
      .filter((r) => r.path === '/posts')
      .map((r) => new URLSearchParams(r.query).get('cursor'));
    expect(cursors).toContain('page+3/=');
  });

  test('the last page has no "Older posts" link', async ({ page }) => {
    const res = await page.goto(`/?cursor=${encodeURIComponent('page+3/=')}`);

    expect(res?.status()).toBe(200);
    await expect(page.locator('main article')).toContainText('Oldest post');
    await expect(page.getByRole('link', { name: 'Older posts' })).toHaveCount(0);
  });

  for (const path of ['/?cursor=', '/?cursor=dup-a&cursor=dup-b']) {
    test(`${path} gets 404 without calling the API`, async ({ request }) => {
      const res = await request.get(path);

      expect(res.status()).toBe(404);
      const sent = (await recordedRequests()).filter((r) => r.path === '/posts' && r.query.startsWith('?cursor'));
      expect(sent.map((r) => r.query)).not.toContain('?cursor=');
      expect(sent.filter((r) => r.query.includes('dup-'))).toEqual([]);
    });
  }
});

test('a cursor the API rejects gets the 404 page', async ({ page }) => {
  // The 404 page's text arrives in the React payload, so this one runs with JavaScript.
  const res = await page.goto('/?cursor=not-a-cursor');

  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  await expect(page.getByRole('main').getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
});
