import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './test.ts';
import { posts } from './fixtures.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';

// The list as a table from 1024 px and as compact rows below it, and its sorting
// (upgrade-studio-post-list design.md §4, §7).

const laptop = { width: 1280, height: 800 };
const smallLaptop = { width: 1024, height: 768 };
const phone = { width: 375, height: 812 };

function table(page: Page) {
  return page.getByRole('main').getByRole('table');
}

function phoneRows(page: Page) {
  return page.getByRole('main').getByRole('list', { name: 'Posts' }).locator('> li');
}

/** A table row's Date cell: the third column. */
function dateCell(row: Locator) {
  return row.locator('td').nth(2);
}

function header(page: Page, name: string) {
  return table(page).getByRole('columnheader', { name: new RegExp(`^${name}`) });
}

test.describe('the table', () => {
  for (const viewport of [smallLaptop, laptop]) {
    test(`${String(viewport.width)} px: columns Title, Status, Date, one row per post`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/');

      await expect(table(page).getByRole('columnheader')).toHaveText(['Title', 'Status', 'Date', 'Actions']);
      await expect(table(page).locator('tbody tr')).toHaveCount(3);
      await expect(table(page).locator('tbody tr').first()).toContainText('Plans');
      await expect(table(page).locator('tbody tr').first()).toContainText('Draft');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test('a draft shows its update, labelled; a published post its publication, unlabelled, after a later edit', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=recent');
    const rows = table(page).locator('tbody tr');

    await expect(dateCell(rows.nth(0))).toHaveText(/^Updated 2 hours ago,/);
    await expect(dateCell(rows.nth(1))).toHaveText(/^3 days ago,/);
  });

  test('a draft that was once published shows its update', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=unpublished');

    await expect(dateCell(table(page).locator('tbody tr').first())).toHaveText(/^Updated 21 Dec 2026,/);
  });

  test('no column, row or label names a creation date', async ({ page }) => {
    await page.setViewportSize(laptop);
    // Plans was created 2 days ago and updated 2 hours ago.
    await page.goto('/?tag=recent');

    await expect(table(page)).not.toContainText('Created');
    await expect(table(page).locator('tbody tr').first()).not.toContainText('2 days ago');
  });

  test('an untitled draft that was once published is named by its creation day', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=untitled');
    const row = table(page).locator('tbody tr').nth(3);

    await expect(row.locator('td').first()).toContainText('Untitled: 1 January 2027');
    await expect(row.getByRole('button', { name: 'Actions for the post from 1 January 2027' })).toBeVisible();
  });

  test('1100 px: status tabs and the table, no status panel', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto('/');

    await expect(table(page)).toBeVisible();
    const tabsInMain = await page.getByRole('navigation', { name: 'Status' }).evaluate((nav) => nav.closest('main') !== null);
    expect(tabsInMain).toBe(true);
  });

  test('each title links to its editor, an untitled post by its date', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=untitled');

    await expect(table(page).getByRole('link', { name: 'Untitled: 27 December 2026' })).toHaveAttribute('href', `/posts/${posts.untitledDraft.id}`);
    await page.goto('/');
    await expect(table(page).getByRole('link', { name: 'Plans', exact: true })).toHaveAttribute('href', `/posts/${posts.plans.id}`);
    await expect(table(page).getByRole('link', { name: 'Hello', exact: true })).toHaveAttribute('href', `/posts/${posts.hello.id}`);
  });

  test('an untitled post reads as its date, italic and muted, announced as untitled, followed by its slug', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=untitled');
    const rows = table(page).locator('tbody tr');

    const draft = rows.nth(0).getByText('27 December 2026', { exact: true });
    await expect(draft).toHaveCSS('font-style', 'italic');
    await expect(rows.nth(0).locator('td').first()).toContainText('Untitled: 27 December 2026');
    // "Untitled:" is for screen readers only: visually hidden, not removed.
    const prefix = rows.nth(0).getByText('Untitled:');
    expect(
      await prefix.evaluate((el) => {
        const style = getComputedStyle(el);
        return { position: style.position, width: style.width, height: style.height, overflow: style.overflow };
      }),
    ).toEqual({ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden' });
    const slug = rows.nth(0).getByText(posts.untitledDraft.slug, { exact: true });
    await expect(slug).toBeVisible();
    // A long slug is cut with an ellipsis; hovering shows all of it.
    await expect(slug).toHaveAttribute('title', posts.untitledDraft.slug);
    await expect(rows.nth(1)).toContainText('5 January 2027');
    const hello = rows.nth(2).getByText('Hello', { exact: true });
    await expect(hello).toHaveCSS('font-style', 'normal');
    await expect(rows.nth(2).locator('td').first()).not.toContainText('Untitled:');
    const muted = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.className = 'text-muted-foreground';
      document.body.append(probe);
      return getComputedStyle(probe).color;
    });
    await expect(draft).toHaveCSS('color', muted);
    await expect(hello).not.toHaveCSS('color', muted);
    await expect(slug).toHaveCSS('color', muted);
  });

  test('a long title stays on one line with an ellipsis, whole in its text and on hover', async ({ page }) => {
    await page.setViewportSize(smallLaptop);
    await page.goto('/?tag=rows');
    const title = table(page).locator('tbody tr').first().getByText(posts.longest.title, { exact: true });

    await expect(title).toHaveAttribute('title', posts.longest.title);
    await expect(title).toHaveCSS('text-overflow', 'ellipsis');
    await expect(title).toHaveCSS('white-space', 'nowrap');
    const fits = await title.evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(fits).toBe(false);
  });

  test('five tags show as three links and a "+2" button that opens the other two', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=rows');
    const row = table(page).locator('tbody tr').first();

    // The first link is the title, to the editor; the tag links follow.
    await expect(row.getByRole('link').filter({ hasNotText: posts.longest.title })).toHaveText(['Code', 'Next.js', 'Tailwind']);
    // At least 24 px tall, the WCAG 2.2 minimum target size.
    const plus = row.getByRole('button', { name: '2 more tags' });
    expect((await plus.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(24);
    await plus.click();
    const more = page.getByRole('dialog');
    await expect(more.getByRole('link')).toHaveText(['CSS', 'Studio']);
    await more.getByRole('link', { name: 'Studio' }).click();
    await expect(page).toHaveURL(/\?tag=studio$/);
  });

  test('every row has the same height, with or without tags or a title', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=rows');

    const heights = await table(page)
      .locator('tbody tr')
      .evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().height)));
    expect(heights).toHaveLength(3);
    expect(new Set(heights).size).toBe(1);
  });

  test('in a row without tags, the title sits on the same line as the other columns', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=rows');

    // The vertical centre of each cell's text, measured from the text itself.
    const offsets = await table(page)
      .locator('tbody tr')
      .evaluateAll((rows) =>
        rows
          .filter((row) => row.querySelector('td a[href*="tag="]') === null)
          .map((row) => {
            const centre = (node: Element) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              const box = range.getBoundingClientRect();
              return box.top + box.height / 2;
            };
            const [titleCell, , updated, created] = [...row.querySelectorAll('td')];
            // The title's own text (or an untitled post's date), not the whole cell.
            const title = titleCell!.querySelector('.font-semibold')!;
            return [centre(updated!) - centre(title), centre(created!) - centre(title)].map((value) => Math.abs(value));
          }),
      );

    expect(offsets.length).toBeGreaterThan(0);
    for (const offset of offsets.flat()) expect(offset).toBeLessThanOrEqual(2);
  });

  test('a row is lightly filled while the pointer is over it', async ({ page }) => {
    await page.setViewportSize(laptop);
    await page.goto('/?tag=rows');
    const row = table(page).locator('tbody tr').nth(1);
    await expect(row.locator('td').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

    await row.hover();

    // The theme's muted fill (#f1f5f9 in light), on the cells so the row's ends can round.
    await expect(row.locator('td').first()).toHaveCSS('background-color', 'rgb(241, 245, 249)');
  });
});

test.describe('sorting from the headers', () => {
  test.use({ viewport: laptop });

  test('Title sorts A to Z and is marked ascending; no other header is marked, and Date is still shown', async ({ page, request }) => {
    await page.goto('/');
    const before = (await recordedRequests(request)).length;

    await header(page, 'Title').getByRole('link').click();

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?sort=title&order=asc']);
    await expect(header(page, 'Title')).toHaveAttribute('aria-sort', 'ascending');
    for (const name of ['Status', 'Date']) {
      await expect(header(page, name)).not.toHaveAttribute('aria-sort');
    }
    await expect(dateCell(table(page).locator('tbody tr').first())).toHaveText(/^1 Dec 2026,/);
  });

  test('the sorted Date header reverses the order', async ({ page, request }) => {
    await page.goto('/');
    await expect(header(page, 'Date')).toHaveAttribute('aria-sort', 'descending');
    const before = (await recordedRequests(request)).length;

    await header(page, 'Date').getByRole('link').click();

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?order=asc']);
    await expect(header(page, 'Date')).toHaveAttribute('aria-sort', 'ascending');
  });

  test('Date, from a title sort, goes back to the default, newest first', async ({ page }) => {
    await page.goto('/?sort=title&order=asc');

    await header(page, 'Date').getByRole('link').click();

    await expect(page).toHaveURL(/\/$/);
    await expect(header(page, 'Date')).toHaveAttribute('aria-sort', 'descending');
  });

  test('Status does not sort', async ({ page }) => {
    await page.goto('/');

    await expect(header(page, 'Status').getByRole('link')).toHaveCount(0);
    await expect(header(page, 'Status')).not.toHaveAttribute('aria-sort');
  });

  test('Drafts, then Date, from a page opened with a cursor', async ({ page, request }) => {
    await page.goto('/?cursor=c1');
    const before = (await recordedRequests(request)).length;

    await page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: /^Drafts/ }).click();
    await expect(page).toHaveURL(/\?status=draft$/);
    await header(page, 'Date').getByRole('link').click();

    await expect.poll(async () => (await listQueriesSince(request, before)).at(-1)).toBe('?status=draft&order=asc');
    await expect(header(page, 'Date')).toHaveAttribute('aria-sort', 'ascending');
    await expect(page.getByRole('navigation', { name: 'Status' }).getByRole('link', { name: /^Drafts/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: phone });

  test('a row shows its title, status and date, no tags or slug, and there is no table', async ({ page }) => {
    await page.goto('/?tag=recent');

    await expect(table(page)).toBeHidden();
    const draft = phoneRows(page).nth(0);
    await expect(draft).toContainText('Plans');
    await expect(draft).toContainText('Draft · Updated 2 hours ago');
    await expect(draft).not.toContainText('2 days ago');
    await expect(draft.getByRole('link', { name: 'Go' })).toHaveCount(0);
    await expect(phoneRows(page).nth(1)).toContainText('Published · 3 days ago');
  });

  test('sorted by title, a published row still shows its publication', async ({ page }) => {
    await page.goto('/?tag=recent&sort=title');

    await expect(phoneRows(page).nth(1)).toContainText('Published · 3 days ago');
    await expect(phoneRows(page).nth(1)).not.toContainText('Updated');
  });

  test('the sheet of a draft that was once published shows when it was first published, then updated', async ({ page }) => {
    await page.goto('/?tag=unpublished');

    await page.getByRole('button', { name: 'Actions for Week notes 51' }).filter({ visible: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Week notes 51' });

    await expect(sheet).toContainText('First published 14 Dec 2026, 08:30');
    await expect(sheet).toContainText('Updated 21 Dec 2026, 10:12');
  });

  test('the sort button shows the current sort and opens the four choices', async ({ page, request }) => {
    await page.goto('/');
    const before = (await recordedRequests(request)).length;
    const sort = page.getByRole('button', { name: 'Sort: Date, newest first' });
    await expect(sort).toHaveText('Date');
    await expect(sort.locator('svg.lucide-arrow-down')).toHaveCount(1);

    await sort.click();
    const choices = page.getByRole('dialog', { name: 'Sort by' }).getByRole('link');
    await expect(choices).toHaveText(['Date, newest first', 'Date, oldest first', 'Title, A to Z', 'Title, Z to A']);
    await expect(choices.first()).toHaveAttribute('aria-current', 'true');
    await page.getByRole('link', { name: 'Title, Z to A' }).click();

    await expect.poll(() => listQueriesSince(request, before)).toEqual(['?sort=title']);
    const titleSort = page.getByRole('button', { name: 'Sort: Title, Z to A' });
    await expect(titleSort).toHaveText('Title Z–A');
    await titleSort.click();
    await expect(page.getByRole('dialog', { name: 'Sort by' }).getByRole('link', { name: 'Title, Z to A' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });
});
