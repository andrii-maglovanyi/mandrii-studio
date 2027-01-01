import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { editorHydrated } from './hydration.ts';
import { posts } from './fixtures.ts';
import { recordedRequests } from './requests.ts';
import { bearer } from './session.ts';

// The slug follows the title until it is edited (specs/studio-editor "Slug follows the
// title until edited", add-studio-post-editor design.md §9). Plans (draft, slug plans)
// follows its title; the untitled draft's slug sea-walk doesn't.
test.use({ baseURL: servers.actions, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

function details(page: Page) {
  return page.getByRole('complementary', { name: 'Post details' });
}

function slug(page: Page) {
  return details(page).getByRole('textbox', { name: 'Slug' });
}

function title(page: Page) {
  return page.getByRole('textbox', { name: 'Title' });
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await editorHydrated(page);
}

async function createBodies(request: APIRequestContext, since: number) {
  return (await recordedRequests(request))
    .slice(since)
    .filter((recorded) => recorded.method !== 'GET' && recorded.path.startsWith('/actions/studio/'))
    .map((recorded) => recorded.body);
}

function save(page: Page) {
  return page.locator('main header').getByRole('button', { name: 'Save', exact: true }).click();
}

test.describe('a new post', () => {
  test('shows the title’s slug as typed, as a preview the API may number', async ({ page }) => {
    await open(page, '/posts/new');

    await title(page).fill('Café au lait');

    await expect(slug(page)).toHaveValue('cafe-au-lait');
    await expect(details(page).getByText("Set when you first save. A number is added if it's taken.")).toBeVisible();
  });

  test('clears the preview when the title stops giving a slug, and sends none', async ({ page, request }) => {
    await open(page, '/posts/new');
    const since = (await recordedRequests(request)).length;

    await title(page).fill('Hello');
    await expect(slug(page)).toHaveValue('hello');
    await title(page).fill('Київ');

    await expect(slug(page)).toHaveValue('');
    await expect(details(page).getByText('A date slug is chosen when you first save.')).toBeVisible();
    await save(page);
    await expect(page).toHaveURL(/\/posts\/00000000-/);
    expect(await createBodies(request, since)).toEqual([{ title: 'Київ', body: '' }]);
  });

  test('shows the API’s numbered slug after the first save', async ({ page, request }) => {
    await open(page, '/posts/new');
    const since = (await recordedRequests(request)).length;

    await title(page).fill('Hello');
    await save(page);

    await expect(page).toHaveURL(/\/posts\/00000000-/);
    await expect(slug(page)).toHaveValue('hello-2');
    expect(await createBodies(request, since)).toEqual([{ title: 'Hello', body: '' }]);
  });

  test('keeps a slug edited by hand, and sends it', async ({ page, request }) => {
    await open(page, '/posts/new');
    const since = (await recordedRequests(request)).length;

    await slug(page).fill('coffee');
    await title(page).fill('Tea');

    await expect(slug(page)).toHaveValue('coffee');
    await save(page);
    await expect(page).toHaveURL(/\/posts\/00000000-/);
    expect(await createBodies(request, since)).toEqual([{ title: 'Tea', body: '', slug: 'coffee' }]);
  });
});

test.describe('an existing draft', () => {
  test('whose slug follows its title gets the new title’s slug, sent with the title', async ({ page, request }) => {
    await open(page, `/posts/${posts.plans.id}`);
    const since = (await recordedRequests(request)).length;

    await expect(details(page).getByText('Follows the title until you edit it.')).toBeVisible();
    await title(page).fill('Plans for 2027');
    await expect(slug(page)).toHaveValue('plans-for-2027');
    await save(page);

    await expect(page.locator('main header').getByRole('status').filter({ visible: true })).toHaveText('Saved');
    expect(await createBodies(request, since)).toEqual([{ title: 'Plans for 2027', slug: 'plans-for-2027' }]);
  });

  test('with a numbered slug still follows, without the number', async ({ page, request }) => {
    await request.patch(`${fakeApi}/actions/studio/posts/${posts.plans.id}`, { data: { slug: 'plans-2' }, headers: bearer });
    await open(page, `/posts/${posts.plans.id}`);

    await title(page).fill('Plans for 2027');

    await expect(slug(page)).toHaveValue('plans-for-2027');
  });

  test('keeps its slug when the title gives none', async ({ page }) => {
    await open(page, `/posts/${posts.plans.id}`);

    await title(page).fill('Київ');

    await expect(slug(page)).toHaveValue('plans');
  });

  test('stops following once the slug is edited', async ({ page }) => {
    await open(page, `/posts/${posts.plans.id}`);

    await slug(page).fill('coffee');
    await title(page).fill('Tea');

    await expect(slug(page)).toHaveValue('coffee');
    await expect(details(page).getByText('Follows the title until you edit it.')).toHaveCount(0);
  });

  test('with its own slug doesn’t follow', async ({ page }) => {
    await open(page, `/posts/${posts.untitledDraft.id}`);

    await title(page).fill('Sea walk');

    await expect(slug(page)).toHaveValue('sea-walk');
  });
});

// The slug's format is checked on leaving the field, and again on each edit while a format
// problem shows, in the browser only (specs/studio-editor "Slug format is checked on leaving
// the field", improve-studio-editor-usability design.md §6).
test.describe('checked on leaving the field', () => {
  const format = 'Use lowercase letters a-z, digits and single hyphens.';
  const plans = `/posts/${posts.plans.id}`;

  async function writes(request: APIRequestContext, since: number) {
    return (await recordedRequests(request)).slice(since).filter((recorded) => recorded.method !== 'GET' && recorded.path.startsWith('/actions/studio/'));
  }

  test('an invalid slug shows its problem when focus leaves, with no request', async ({ page, request }) => {
    await open(page, plans);
    const since = (await recordedRequests(request)).length;
    await slug(page).fill('My Slug!!');
    await expect(details(page).getByText(format)).toHaveCount(0);

    await details(page).getByRole('textbox', { name: 'Add a tag' }).focus();

    await expect(details(page).getByText(format)).toBeVisible();
    expect(await writes(request, since)).toEqual([]);
  });

  test('while the problem shows, each edit checks again', async ({ page, request }) => {
    await open(page, plans);
    const since = (await recordedRequests(request)).length;
    await slug(page).fill('My Slug!!');
    await slug(page).blur();
    await expect(details(page).getByText(format)).toBeVisible();

    await slug(page).fill('My Slug');
    await expect(details(page).getByText(format)).toBeVisible();
    await slug(page).fill('my-slug');

    await expect(details(page).getByText(format)).toHaveCount(0);
    expect(await writes(request, since)).toEqual([]);
  });

  test('a problem found by Cmd/Ctrl+S is checked again on each edit too', async ({ page, request }) => {
    await open(page, plans);
    const since = (await recordedRequests(request)).length;
    await slug(page).fill('My Slug!!');
    await slug(page).press('ControlOrMeta+s');
    await expect(details(page).getByText(format)).toBeVisible();
    await expect(slug(page)).toBeFocused();

    await slug(page).fill('My Slug');
    await expect(details(page).getByText(format)).toBeVisible();
    await slug(page).fill('my-slug');

    await expect(details(page).getByText(format)).toHaveCount(0);
    expect(await writes(request, since)).toEqual([]);
  });

  test('a slug that follows the title isn’t checked when focus passes through it', async ({ page }) => {
    await open(page, '/posts/new');
    await title(page).fill('Hello');
    await slug(page).focus();

    await slug(page).blur();

    await expect(details(page).getByText(format)).toHaveCount(0);
  });

  test('a taken slug’s problem clears on the next edit', async ({ page }) => {
    await open(page, plans);
    await slug(page).fill('hello');
    await save(page);
    await expect(details(page).getByText('Another post uses this slug.')).toBeVisible();

    await slug(page).press('End');
    await slug(page).pressSequentially('x');

    await expect(details(page).getByText('Another post uses this slug.')).toHaveCount(0);
  });
});

// Code review: an empty slug on a new post isn't sent (the API makes one), so it isn't a problem.
test('a new post’s slug cleared and left shows no problem, and later edits aren’t checked as typed', async ({ page }) => {
  await open(page, '/posts/new');
  await title(page).fill('Hello');
  await slug(page).fill('');

  await slug(page).blur();
  await expect(details(page).getByText('Use lowercase letters a-z, digits and single hyphens.')).toHaveCount(0);
  await slug(page).fill('My');

  await expect(details(page).getByText('Use lowercase letters a-z, digits and single hyphens.')).toHaveCount(0);
});

// Code review: a new post's empty slug isn't sent, so clearing an invalid one clears its problem.
test('a new post’s invalid slug, left and then cleared, shows no problem', async ({ page }) => {
  await open(page, '/posts/new');
  await title(page).fill('Hello');
  await slug(page).fill('My Slug!!');
  await slug(page).blur();
  await expect(details(page).getByText('Use lowercase letters a-z, digits and single hyphens.')).toBeVisible();

  await slug(page).fill('');

  await expect(details(page).getByText('Use lowercase letters a-z, digits and single hyphens.')).toHaveCount(0);
  await slug(page).fill('My');
  await expect(details(page).getByText('Use lowercase letters a-z, digits and single hyphens.')).toHaveCount(0);
});
