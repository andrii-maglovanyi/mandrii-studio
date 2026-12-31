import { expect, type Page } from '@playwright/test';
import { test } from './test.ts';
import { fakeApi, servers, siteUrl } from '../playwright.config.ts';
import { posts } from './fixtures.ts';

// The "…" menu of each post (upgrade-studio-post-list design.md §6), on the server whose
// fake API keeps a list that actions change. It starts as Plans (draft), Hello
// (published) and the untitled draft from 27 December 2026.
test.use({ server: 'actions' });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

function menuButton(page: Page, name: string) {
  return page.getByRole('button', { name: `Actions for ${name}` }).filter({ visible: true });
}

test('a draft’s menu offers Publish and Delete', async ({ page }) => {
  await page.goto('/');

  await menuButton(page, 'Plans').click();

  await expect(page.getByRole('menuitem')).toHaveText(['Publish', 'Delete']);
});

test('a published post’s menu works from the keyboard and Escape returns focus', async ({ page }) => {
  await page.goto('/');

  await menuButton(page, 'Hello').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem')).toHaveText(['View on site', 'Unpublish', 'Delete']);
  await page.keyboard.press('Escape');

  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(menuButton(page, 'Hello')).toBeFocused();
});

test('View on site opens the post on the public site in a new tab', async ({ page }) => {
  await page.goto('/');
  await menuButton(page, 'Hello').click();

  const item = page.getByRole('menuitem', { name: 'View on site' });
  await expect(item).toHaveAttribute('href', `${siteUrl}/posts/hello`);
  await expect(item).toHaveAttribute('target', '_blank');
  await expect(item).toHaveAttribute('rel', 'noopener noreferrer');
});

test('an untitled post’s menu button is named by its date', async ({ page }) => {
  await page.goto('/');

  await expect(menuButton(page, 'the post from 27 December 2026')).toHaveCount(1);
});

test('without SITE_URL, no menu offers View on site', async ({ page }) => {
  await page.goto(`${servers.posts}/`);

  await page.getByRole('button', { name: 'Actions for Hello' }).filter({ visible: true }).click();

  await expect(page.getByRole('menuitem')).toHaveText(['Unpublish', 'Delete']);
});

test.describe('on a phone', () => {
  // The sheet slides in; without motion it is in place at once, so boxes measure where it stays.
  test.use({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });

  test('the menu is a bottom sheet with the title, status, exact dates and tag links', async ({ page }) => {
    await page.goto('/');

    await menuButton(page, 'Plans').click();
    const sheet = page.getByRole('dialog', { name: 'Plans' });

    await expect(sheet).toContainText('Draft');
    await expect(sheet).toContainText('Updated 28 Dec 2026, 14:05');
    // A draft never published has no publication line, and no sheet names a creation date.
    await expect(sheet).not.toContainText(/First published|Published \d/);
    await expect(sheet).not.toContainText('Created');
    await expect(sheet).not.toContainText('20 Dec 2026');
    await expect(sheet.getByRole('button')).toHaveText(['Publish', 'Delete']);
    await sheet.getByRole('link', { name: 'Go' }).click();
    await expect(page).toHaveURL(/\?tag=go$/);
  });

  test('a published post’s sheet shows when it was published, then updated', async ({ page }) => {
    await page.goto('/');

    await menuButton(page, 'Hello').click();
    const sheet = page.getByRole('dialog', { name: 'Hello' });

    await expect(sheet).toContainText('Published 1 Dec 2026, 09:00');
    await expect(sheet).toContainText('Updated 27 Dec 2026, 23:30');
    await expect(sheet).not.toContainText('First published');
    await expect(sheet).not.toContainText('Created');
  });

  test('an untitled post’s sheet shows its date and slug', async ({ page }) => {
    await page.goto('/');

    await menuButton(page, 'the post from 27 December 2026').click();
    // Announced as untitled, like the row; "Untitled:" is visually hidden.
    const sheet = page.getByRole('dialog', { name: 'Untitled: 27 December 2026', exact: true });

    await expect(sheet).toContainText(posts.untitledDraft.slug);
    expect(
      await sheet.getByText('Untitled:').evaluate((el) => {
        const style = getComputedStyle(el);
        return { position: style.position, width: style.width, height: style.height, overflow: style.overflow };
      }),
    ).toEqual({ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden' });
  });

  test('the sheet’s tag links and actions, and the menu button, have a 44 by 44 px area', async ({ page }) => {
    await page.goto('/');
    const button = menuButton(page, 'Hello');
    const box = await button.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await button.click();
    const sheet = page.getByRole('dialog', { name: 'Hello' });
    // all() doesn't wait: first wait for what the sheet must hold, the tags Go and Notes and
    // View on site, then Unpublish and Delete.
    await expect(sheet.getByRole('link')).toHaveText(['Go', 'Notes', 'View on site']);
    await expect(sheet.getByRole('button')).toHaveText(['Unpublish', 'Delete']);
    for (const target of [...(await sheet.getByRole('link').all()), ...(await sheet.getByRole('button').all())]) {
      const area = await target.boundingBox();
      expect(area?.height ?? 0, await target.innerText()).toBeGreaterThanOrEqual(44);
      expect(area?.width ?? 0, await target.innerText()).toBeGreaterThanOrEqual(44);
    }
  });
});
