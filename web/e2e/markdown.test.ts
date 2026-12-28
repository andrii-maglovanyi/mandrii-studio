import { expect, test } from '@playwright/test';
import { fakeApiPort } from '../playwright.config.ts';
import type { RecordedRequest } from './fake-api.ts';

// The post body is rendered on the server; check it as a browser without JavaScript sees it.
test.use({ javaScriptEnabled: false });

test.beforeEach(async ({ page }) => {
  const res = await page.goto('/posts/markdown');
  expect(res?.status()).toBe(200);
});

/** The post's own content, so the page's Next.js scripts don't count. */
const body = (page: import('@playwright/test').Page) => page.locator('main article');

test('renders bold, lists, GFM tables, and ## as h3', async ({ page }) => {
  await expect(body(page).locator('strong')).toHaveText('bold');
  await expect(body(page).locator('ul:not(.contains-task-list) > li')).toHaveText(['one', 'two']);
  await expect(body(page).locator('table td')).toHaveText(['1', '2']);
  await expect(body(page).getByRole('heading', { level: 3, name: 'Heading', exact: true })).toHaveCount(1);
});

test('renders GFM strikethrough and task lists', async ({ page }) => {
  await expect(body(page).locator('del')).toHaveText('deleted');
  const boxes = body(page).locator('input[type="checkbox"]');
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(0)).toBeChecked();
  await expect(boxes.nth(1)).not.toBeChecked();
  await expect(boxes.nth(0)).toBeDisabled();
});

test('drops raw HTML: no elements from it and none of it as text', async ({ page }) => {
  const text = await body(page).innerText();

  expect(text).toContain('hi bold end');
  expect(text).not.toContain('<script>');
  expect(text).not.toContain('alert(1)');
  expect(text).not.toContain('<b>');
  await expect(body(page).locator('script, b')).toHaveCount(0);
});

test('shows an unsafe link as plain text', async ({ page }) => {
  await expect(body(page).getByText('click', { exact: true })).toBeVisible();
  await expect(body(page).locator('a', { hasText: 'click' })).toHaveCount(0);
  for (const href of await body(page).locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))) {
    expect(href ?? '').not.toMatch(/^(javascript:|$)/);
  }
});

test('keeps safe links and GFM autolinks as links', async ({ page }) => {
  await expect(body(page).getByRole('link', { name: 'site', exact: true })).toHaveAttribute('href', 'https://example.com/');
  await expect(body(page).getByRole('link', { name: 'https://example.org/page' })).toHaveAttribute(
    'href',
    'https://example.org/page',
  );
});

test('footnotes link both ways, have accessible names, and a visually hidden heading', async ({ page }) => {
  const reference = body(page).locator('sup a');
  await expect(reference).toHaveAttribute('href', /^#.+/);
  await expect(reference).toHaveAttribute('aria-describedby', /.+/);
  const referenceId = await reference.getAttribute('id');
  expect(referenceId).toBeTruthy();

  // The reference points at the note, and the note's backlink points back at the reference.
  const noteId = (await reference.getAttribute('href'))?.slice(1) ?? '';
  const note = body(page).locator(`[id="${noteId}"]`);
  await expect(note).toContainText('The note.');
  const backlink = note.locator('a[data-footnote-backref]');
  await expect(backlink).toHaveAttribute('href', `#${referenceId}`);
  await expect(backlink).toHaveAttribute('aria-label', /.+/);

  // The "Footnotes" heading is for screen readers: present, but not visible on screen.
  const heading = body(page).getByRole('heading', { name: 'Footnotes' });
  await expect(heading).toHaveCount(1);
  const box = await heading.boundingBox();
  expect(box?.width ?? 0).toBeLessThanOrEqual(1);
});

test('shows an image as its alt text and never fetches it', async ({ page }) => {
  await expect(body(page).locator('img')).toHaveCount(0);
  await expect(body(page)).toContainText('A diagram');
  const res = await fetch(`http://127.0.0.1:${fakeApiPort}/__requests`);
  const requests = (await res.json()) as RecordedRequest[];
  expect(requests.filter((r) => r.path === '/diagram.png')).toEqual([]);
});

test('shifts headings down one level, keeps ###### as h6, and leaves one h1', async ({ page }) => {
  await expect(body(page).locator('h2')).toHaveText('One');
  await expect(body(page).locator('h6')).toHaveText(['Five', 'Six']);
  await expect(page.locator('h1')).toHaveCount(1);
});
