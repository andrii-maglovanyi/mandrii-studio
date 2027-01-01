import { randomUUID } from 'node:crypto';
import { expect, test, type Page, type Route } from '@playwright/test';
import { fakeApi } from '../playwright.config.ts';
import { backgroundOf, contrast } from './colours.ts';
import { recordedRequests } from './requests.ts';
import { testSessionToken } from './session.ts';
import { chooseTheme, themeSetups } from './theme-setups.ts';

// The link page (add-owner-login specs/studio-sign-in "The link page asks before signing in",
// "A failed link request can be retried", "A bad link says so", "One sign-in request at a time",
// design.md §9). Signed out: an empty context. The fake API accepts a fresh token once; these two
// it always refuses with 400.
test.use({ storageState: { cookies: [], origins: [] } });
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const usedToken = 'u'.repeat(43);
const expiredToken = 'e'.repeat(43);
/** A token of the API's shape (43 base64url characters) the fake API hasn't seen. */
const freshToken = () => `f${randomUUID().replaceAll('-', '')}ffffffffff`;

const signIn = (page: Page) => page.getByRole('button', { name: 'Sign in' });
/** Every value the tab keeps (the list keeps its own address there too). */
const kept = (page: Page) => page.evaluate(() => Object.values(sessionStorage).map(String));

/** The tokens the fake API received on POST /auth/sessions after the first `since` requests. */
async function sessionRequestsSince(page: Page, since: number): Promise<unknown[]> {
  return (await recordedRequests(page.request))
    .slice(since)
    .filter((recorded) => recorded.method === 'POST' && recorded.path === '/auth/sessions')
    .map((recorded) => (recorded.body as { token?: unknown } | undefined)?.token);
}

async function openLink(page: Page, token: string) {
  await page.goto(`/sign-in/link#${token}`);
  await expect(signIn(page)).toBeEnabled();
}

async function expectSignedIn(page: Page) {
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Posts');
  await expect(page.getByRole('main').locator('a[href^="/posts/"]:not([href="/posts/new"])').filter({ visible: true }).first()).toBeVisible();
}

// Impeccable audit (add-owner-login tasks 5.2): white on the bright orange is 3.56:1.
for (const setup of themeSetups) {
  test(`${setup.name}: “Sign in” has at least 4.5:1 contrast`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: setup.system });
    if (setup.chosen !== undefined) await chooseTheme(context, setup.chosen);
    await openLink(page, freshToken());

    const colour = await signIn(page).evaluate((el) => getComputedStyle(el).color);
    const background = await backgroundOf(signIn(page));
    expect(contrast(colour, background), `${colour} on ${background}`).toBeGreaterThanOrEqual(4.5);
  });
}

test('opening the link sends nothing, asks first and takes the token out of the address', async ({ page }) => {
  const token = freshToken();
  const since = (await recordedRequests(page.request)).length;

  await openLink(page, token);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Finish signing in');
  await expect(page.getByRole('main')).toContainText('Sign in to this browser on this device.');
  expect(page.url()).toMatch(/\/sign-in\/link$/);
  expect(await kept(page)).toContain(token);
  expect(await page.content()).not.toContain(token);
  expect(await sessionRequestsSince(page, since)).toEqual([]);
});

test.describe('before the page’s script runs', () => {
  const held: Route[] = [];
  test.afterEach(async () => {
    for (const route of held.splice(0)) await route.abort().catch(() => undefined);
  });

  test('“Sign in” is disabled and a press spends nothing', async ({ page }) => {
    await page.route('**/_next/static/chunks/**/*.js', (route) => {
      held.push(route);
    });
    const since = (await recordedRequests(page.request)).length;
    await page.goto(`/sign-in/link#${freshToken()}`, { waitUntil: 'commit' });

    await expect(signIn(page)).toBeDisabled();
    await signIn(page).click({ force: true });

    expect(await sessionRequestsSince(page, since)).toEqual([]);
  });
});

test('a reload before pressing still signs in', async ({ page }) => {
  const token = freshToken();
  await openLink(page, token);

  await page.reload();
  await expect(signIn(page)).toBeEnabled();
  await signIn(page).click();

  await expectSignedIn(page);
});

test('“Sign in” sets the session cookie, opens the list and forgets the token', async ({ page, context }) => {
  const token = freshToken();
  await openLink(page, token);
  const since = (await recordedRequests(page.request)).length;

  await signIn(page).click();

  await expectSignedIn(page);
  expect(await sessionRequestsSince(page, since)).toEqual([token]);
  const cookie = (await context.cookies()).find((candidate) => candidate.name === '__Host-session');
  expect(cookie).toMatchObject({ value: testSessionToken, httpOnly: true, secure: true, sameSite: 'Lax', path: '/', domain: '127.0.0.1' });
  // The fake API's session ends 30 days on.
  expect(Math.abs((cookie?.expires ?? 0) - (Date.now() / 1000 + 30 * 24 * 3600))).toBeLessThan(120);
  expect(await page.evaluate(() => document.cookie)).not.toContain('__Host-session');
  expect(await kept(page)).not.toContain(token);
  expect(await page.content()).not.toContain(token);
});

test('a 503 says so, keeps the token and focus on “Sign in”, and a press after recovery signs in', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__sessions?mode=503`);
  const token = freshToken();
  await openLink(page, token);

  await signIn(page).click();

  await expect(page.getByRole('status')).toHaveText("Couldn't sign in. Try again.");
  await expect(signIn(page)).toBeEnabled();
  await expect(signIn(page)).toBeFocused();
  expect(await kept(page)).toContain(token);

  await request.post(`${fakeApi}/actions/__sessions?mode=ok`);
  await signIn(page).click();
  await expectSignedIn(page);
});

for (const [name, open] of [
  ['a used link', (page: Page) => openLink(page, usedToken)],
  ['an expired link', (page: Page) => openLink(page, expiredToken)],
] as const) {
  test(`${name} says so, with focus on its heading, a way back and no cookie, also after a reload`, async ({ page, context }) => {
    await open(page);
    await signIn(page).click();

    const heading = page.getByRole('heading', { level: 1, name: 'Link expired' });
    await expect(heading).toBeFocused();
    await expect(page.getByRole('main')).toContainText('This sign-in link has expired or was already used.');
    await expect(page.getByRole('link', { name: 'Get a new link' })).toHaveAttribute('href', '/sign-in');
    expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain('__Host-session');
    expect(await kept(page)).toEqual([]);

    await page.reload();
    await expect(heading).toBeVisible();
  });
}

test('no token shows “Link expired” at once, and nothing is sent', async ({ page }) => {
  const since = (await recordedRequests(page.request)).length;

  await page.goto('/sign-in/link');

  await expect(page.getByRole('heading', { level: 1, name: 'Link expired' })).toBeFocused();
  expect(await sessionRequestsSince(page, since)).toEqual([]);
});

test('a token of the wrong shape is never sent', async ({ page }) => {
  const since = (await recordedRequests(page.request)).length;

  await page.goto('/sign-in/link#short');

  await expect(page.getByRole('heading', { level: 1, name: 'Link expired' })).toBeVisible();
  expect(await sessionRequestsSince(page, since)).toEqual([]);
});

test('while held, a double click sends one request, keeps focus and never says the link expired', async ({ page, request }) => {
  await request.post(`${fakeApi}/actions/__sessions?mode=hold`);
  const token = freshToken();
  await openLink(page, token);
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.body.innerText.includes('Link expired')) document.documentElement.dataset.sawExpired = '1';
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const since = (await recordedRequests(page.request)).length;

  await signIn(page).dblclick();

  const signingIn = page.getByRole('button', { name: 'Signing in…' });
  await expect(signingIn).toHaveAttribute('aria-disabled', 'true');
  await expect(signingIn).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('Signing in…');
  await expect.poll(() => sessionRequestsSince(page, since)).toEqual([token]);

  await request.post(`${fakeApi}/actions/__sessions-release`);
  await expectSignedIn(page);
  expect(await sessionRequestsSince(page, since)).toEqual([token]);
  expect(await page.evaluate(() => document.documentElement.dataset.sawExpired)).toBeUndefined();
});
