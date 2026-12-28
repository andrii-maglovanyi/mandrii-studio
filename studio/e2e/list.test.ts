import { expect, test } from '@playwright/test';
import { posts } from './fixtures.ts';

// Successful pages must work from the server's HTML alone.
test.use({ javaScriptEnabled: false });

test('the page has one h1, the language and the title', async ({ page }) => {
  const res = await page.goto('/');

  expect(res?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Posts · Mandrii Studio');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Posts');
  await expect(page.locator('h1')).toHaveCount(1);
});

test('drafts and published posts are listed in the API’s order, with status, tags and date', async ({ page }) => {
  await page.goto('/');
  const items = page.locator('main ol > li');

  await expect(items).toHaveCount(3);
  await expect(items.getByRole('link', { name: /^(Plans|Hello|Zebra)$/ })).toHaveText(['Plans', 'Hello', 'Zebra']);

  const plans = items.nth(0);
  await expect(plans.getByRole('link', { name: 'Plans' })).toHaveAttribute('href', `/posts/${posts.plans.id}`);
  await expect(plans).toContainText('Draft');
  await expect(plans).toContainText('Go');
  await expect(plans).toContainText('Updated 28 Dec 2026, 14:05');
  await expect(plans.locator('time')).toHaveAttribute('datetime', posts.plans.updatedAt);

  const hello = items.nth(1);
  await expect(hello.getByRole('link', { name: 'Hello' })).toHaveAttribute('href', `/posts/${posts.hello.id}`);
  await expect(hello).toContainText('Published');
  await expect(hello).toContainText('Go');
  await expect(hello).toContainText('Notes');
  await expect(hello).toContainText('Updated 27 Dec 2026, 23:30');
  await expect(hello.locator('time')).toHaveAttribute('datetime', posts.hello.updatedAt);
});

test('a post without a title is named by its date, in italics and muted, with its slug', async ({ page }) => {
  await page.goto('/?tag=untitled');
  const items = page.locator('main ol > li');

  const draft = items.nth(0);
  const draftLink = draft.getByRole('link', { name: 'Untitled: 27 December 2026' });
  await expect(draftLink).toHaveText('Untitled: 27 December 2026');
  await expect(draftLink).toHaveAttribute('href', `/posts/${posts.untitledDraft.id}`);
  await expect(draftLink.locator('time')).toHaveAttribute('datetime', posts.untitledDraft.createdAt);
  await expect(items.nth(1).getByRole('link', { name: 'Untitled: 5 January 2027' })).toBeVisible();

  // The same colour as any muted text, and italic, so it differs by more than colour.
  const muted = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.className = 'text-muted-foreground';
    document.body.append(probe);
    return getComputedStyle(probe).color;
  });
  const styleOf = (link: typeof draftLink) =>
    link.evaluate((el) => ({ color: getComputedStyle(el).color, fontStyle: getComputedStyle(el).fontStyle }));
  expect(await styleOf(draftLink)).toEqual({ color: muted, fontStyle: 'italic' });

  // "Untitled: " is for screen readers only: in the accessible name, not on screen.
  const prefix = draftLink.getByText('Untitled:');
  expect(
    await prefix.evaluate((el) => {
      const style = getComputedStyle(el);
      return { position: style.position, width: style.width, height: style.height, overflow: style.overflow };
    }),
  ).toEqual({ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden' });

  // The slug comes right after the link, in the muted colour.
  expect(
    await draftLink.evaluate((el) => {
      const next = el.nextElementSibling;
      return next && { text: next.textContent, color: getComputedStyle(next).color };
    }),
  ).toEqual({ text: 'sea-walk', color: muted });

  const hello = items.nth(2).getByRole('link', { name: 'Hello', exact: true });
  const helloStyle = await styleOf(hello);
  expect(helloStyle.fontStyle).toBe('normal');
  expect(helloStyle.color).not.toBe(muted);
  await expect(items.nth(2)).not.toContainText(posts.hello.slug);
});

// WebKit (Safari, VoiceOver) drops the list role from a list styled with list-style: none
// unless it is set explicitly. Chromium keeps it either way, so the attribute is checked.
test('the post list and each tag list keep their list role', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('main ol')).toHaveAttribute('role', 'list');
  await expect(page.locator('main ol > li').first().locator('ul')).toHaveAttribute('role', 'list');
});

test('sorted by first publication, a never-published draft says so', async ({ page }) => {
  await page.goto('/?sort=publishedAt');
  const items = page.locator('main ol > li');

  await expect(items.nth(0)).toContainText('First published 1 Dec 2026, 09:00');
  await expect(items.nth(0).locator('time')).toHaveAttribute('datetime', posts.hello.publishedAt);
  await expect(items.nth(1)).toContainText('Not published');
  await expect(items.nth(1).locator('time')).toHaveCount(0);
});
