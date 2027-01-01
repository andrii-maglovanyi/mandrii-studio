import { expect, test, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { recordedRequests } from './requests.ts';
import { bearer } from './session.ts';

// The preview and the Write/Preview tabs (specs/studio-editor "Preview matches the site",
// "Editor fields and tabs are accessible", add-studio-post-editor design.md §6).
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const plans = `/posts/${posts.plans.id}`;

async function open(page: Page, path = plans) {
  await page.goto(path);
  await editorHydrated(page);
}

function body(page: Page) {
  return page.getByRole('textbox', { name: 'Body' });
}

function tab(page: Page, name: 'Write' | 'Preview') {
  return page.getByRole('tab', { name, exact: true });
}

function preview(page: Page) {
  return page.getByRole('tabpanel', { name: 'Preview' });
}

// As the site's own Markdown test: a raw HTML block goes entirely, inline tags go and their text stays.
const sample = '# Day one\n\nA **bold** start.\n\n<script>alert(1)</script>\n\nhi <b>loud</b> end\n\n![The sea](sea.jpg)';

test('the preview renders the body as the site does: h2 headings, no raw HTML, images as alt text', async ({ page }) => {
  await open(page);
  const images: string[] = [];
  page.on('request', (req) => {
    if (req.resourceType() === 'image') images.push(req.url());
  });

  await body(page).fill(sample);
  await tab(page, 'Preview').click();

  await expect(preview(page).getByRole('heading', { level: 1 })).toHaveText('Plans');
  await expect(preview(page).getByRole('heading', { level: 2 })).toHaveText('Day one');
  await expect(preview(page).locator('strong')).toHaveText('bold');
  await expect(preview(page).locator('b, script')).toHaveCount(0);
  await expect(preview(page)).toContainText('hi loud end');
  await expect(preview(page)).not.toContainText('alert(1)');
  await expect(preview(page)).not.toContainText('<b>');
  await expect(preview(page)).toContainText('The sea');
  await expect(preview(page).locator('img')).toHaveCount(0);
  expect(images).toEqual([]);
});

test('Heading then Preview gives an h2, the level under the page title', async ({ page }) => {
  await open(page);
  await body(page).fill('Writing');
  await body(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 3));

  await page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Heading', exact: true }).click();
  await tab(page, 'Preview').click();

  await expect(preview(page).getByRole('heading', { level: 2 })).toHaveText('Writing');
});

test('an unsafe link shows as its text', async ({ page }) => {
  await open(page);

  await body(page).fill('[click](javascript:alert(1))');
  await tab(page, 'Preview').click();

  await expect(preview(page).getByText('click')).toBeVisible();
  await expect(preview(page).getByRole('link')).toHaveCount(0);
});

test('the preview’s spacing matches the same Markdown with only the browser’s styles and the site’s line height', async ({ page }) => {
  await open(page);
  await body(page).fill('# Day one\n\nFirst paragraph.\n\nSecond paragraph.\n\n- one\n- two');
  await tab(page, 'Preview').click();
  await expect(preview(page).getByRole('heading', { level: 2 })).toBeVisible();

  const properties = ['margin-top', 'margin-bottom', 'margin-left', 'padding-left', 'font-size', 'line-height'];
  const read = (root: string) =>
    page.evaluate(
      ([rootSelector, names]) => {
        const scope = document.querySelector(rootSelector)!;
        return ['h2', 'p', 'ul', 'li'].map((tag) => {
          const style = getComputedStyle(scope.querySelector(tag)!);
          return [tag, ...names.map((name) => style.getPropertyValue(name))];
        });
      },
      [root, properties] as const,
    );
  const shown = await read('[data-post-preview]');

  // The same HTML the site renders, in a page with no styles but the site's line height.
  await page.setContent(
    '<div id="bare" style="line-height: 1.625"><h2>Day one</h2><p>First paragraph.</p><p>Second paragraph.</p><ul><li>one</li><li>two</li></ul></div>',
  );
  expect(shown).toEqual(await read('#bare'));
});

test('an untitled new post is headed by today’s London date', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
  await open(page, '/posts/new');

  await body(page).fill('Cold.');
  await tab(page, 'Preview').click();

  await expect(preview(page).getByRole('heading', { level: 1 })).toHaveText('30 December 2026');
});

test('an empty body previews as Nothing to preview yet.', async ({ page }) => {
  await open(page);

  await body(page).fill('');
  await tab(page, 'Preview').click();

  await expect(preview(page)).toContainText('Nothing to preview yet.');
});

test('Write again keeps the text and the cursor, and nothing was sent', async ({ page, request }) => {
  await open(page);
  const since = (await recordedRequests(request)).length;
  await body(page).fill('Cold and bright.');
  await body(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(4, 4));

  await tab(page, 'Preview').click();
  await tab(page, 'Write').click();

  await expect(body(page)).toHaveValue('Cold and bright.');
  expect(await body(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(4);
  const writes = (await recordedRequests(request)).slice(since).filter((recorded) => recorded.method !== 'GET');
  expect(writes).toEqual([]);
});

test('the tabs are a tab list moved with the arrow keys, each panel named by its tab', async ({ page }) => {
  await open(page);

  await expect(page.getByRole('tablist')).toHaveCount(1);
  await expect(tab(page, 'Write')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Write').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'Preview')).toBeFocused();
  await expect(tab(page, 'Preview')).toHaveAttribute('aria-selected', 'true');
  await expect(preview(page)).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'Write')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Write' })).toBeVisible();
});

test('the Markdown renderer is loaded only when Preview is first opened', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (req) => {
    if (req.resourceType() === 'script') scripts.push(req.url());
  });
  await open(page);
  const before = scripts.length;

  await tab(page, 'Preview').click();
  await expect(preview(page).getByRole('heading', { level: 1 })).toBeVisible();

  expect(scripts.length).toBeGreaterThan(before);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('Preview shows the post, with the toolbar out of the way', async ({ page }) => {
    await open(page);

    await tab(page, 'Preview').click();

    await expect(preview(page).getByRole('heading', { level: 1 })).toHaveText('Plans');
    await expect(page.getByRole('toolbar', { name: 'Formatting' }).filter({ visible: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  });
});

// Second code review: long content stays within a phone's width.
test.describe('long content on a phone', () => {
  test.use({ viewport: { width: 375, height: 760 } });

  test('a long code line and a long address don’t make the page scroll sideways', async ({ page }) => {
    await open(page);
    const long = 'x'.repeat(300);
    await body(page).fill(`\`\`\`\nconst line = "${long}";\n\`\`\`\n\nhttps://example.com/${long}`);

    await tab(page, 'Preview').click();

    await expect(preview(page).locator('pre')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  });
});

// Third code review: a renderer that can't load doesn't take the editor down with it.
test('a Preview that can’t load says so, keeps the text, and loads on Try again', async ({ page }) => {
  await open(page);
  await body(page).fill('Kept **text**.');
  await page.route('**/_next/static/chunks/**', (route) => route.abort('failed'));

  await tab(page, 'Preview').click();

  await expect(page.getByText('Preview couldn’t load.')).toBeVisible();
  await page.unroute('**/_next/static/chunks/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(preview(page).locator('strong')).toHaveText('text');
  await tab(page, 'Write').click();
  await expect(body(page)).toHaveValue('Kept **text**.');
});

// An untitled post's preview date is the one the site shows, once (specs/studio-editor
// "Preview matches the site", improve-studio-editor-usability design.md §10). The untitled draft
// is published (and unpublished) through the actions API first.
test.describe('an untitled post’s date', () => {
  const sea = `/actions/studio/posts/${posts.untitledDraft.id}`;

  test('a published one shows its date once: as the heading, with only its tags under it', async ({ page, request }) => {
    await request.put(`${fakeApi}${sea}/tags`, { data: { tags: ['Notes'] }, headers: bearer });
    await request.put(`${fakeApi}${sea}/publication`, { headers: bearer });
    await open(page, `/posts/${posts.untitledDraft.id}`);

    await tab(page, 'Preview').click();

    const heading = await preview(page).getByRole('heading', { level: 1 }).textContent();
    expect(heading).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    await expect(preview(page).locator('h1 + p')).toHaveText('Notes');
    const text = (await preview(page).textContent()) ?? '';
    expect(text.split(heading!).length - 1).toBe(1);
  });

  test('a draft published before is headed by its first publication, not today', async ({ page, request }) => {
    await request.put(`${fakeApi}${sea}/publication`, { headers: bearer });
    await request.delete(`${fakeApi}${sea}/publication`, { headers: bearer });
    const { publishedAt } = (await (await request.get(`${fakeApi}${sea}`, { headers: bearer })).json()) as { publishedAt: string };
    await page.clock.setFixedTime(new Date('2030-06-01T12:00:00Z'));
    await open(page, `/posts/${posts.untitledDraft.id}`);

    await tab(page, 'Preview').click();

    const heading = preview(page).getByRole('heading', { level: 1 });
    await expect(heading).toContainText(String(new Date(publishedAt).getUTCFullYear()));
    await expect(heading).not.toContainText('2030');
  });
});
