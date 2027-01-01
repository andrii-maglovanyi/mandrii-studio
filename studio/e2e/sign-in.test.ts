import { expect, test, type Page, type Route } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { backgroundOf, contrast } from './colours.ts';
import { recordedRequests } from './requests.ts';
import { chooseTheme, themeSetups } from './theme-setups.ts';

// The sign-in page (add-owner-login specs/studio-sign-in "Sign-in page", "An address the API
// refuses is a field problem", "One sign-in request at a time", design.md §9). Signed out:
// these start from an empty context.
test.use({ storageState: { cookies: [], origins: [] } });

const field = (page: Page) => page.getByRole('textbox', { name: 'Email' });
const button = (page: Page) => page.getByRole('button', { name: 'Email me a sign-in link' });

/** The bodies of the sign-in link requests the fake API received after the first `since` requests. */
async function linkRequestsSince(page: Page, since: number): Promise<unknown[]> {
  return (await recordedRequests(page.request))
    .slice(since)
    .filter((recorded) => recorded.method === 'POST' && recorded.path === '/auth/sign-in-links')
    .map((recorded) => recorded.body);
}

/** Opens /sign-in and waits until its script runs: the button is enabled then. */
async function openReady(page: Page) {
  await page.goto('/sign-in');
  await expect(button(page)).toBeEnabled();
}

test('the page has the heading, a described email field and the button', async ({ page }) => {
  await page.goto('/sign-in');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  await expect(page).toHaveTitle('Sign in · Mandrii Studio');
  await expect(field(page)).toHaveAttribute('type', 'email');
  await expect(field(page)).toHaveAttribute('autocomplete', 'email');
  await expect(field(page)).toHaveAttribute('inputmode', 'email');
  await expect(button(page)).toBeVisible();
});

test.describe('before the page’s script runs', () => {
  const held: Route[] = [];
  test.afterEach(async () => {
    for (const route of held.splice(0)) await route.abort().catch(() => undefined);
  });

  test('the button is disabled, a submit sends nothing, the live region exists and a noscript note says why', async ({ page }) => {
    await page.route('**/_next/static/chunks/**/*.js', (route) => {
      held.push(route);
    });
    const since = (await recordedRequests(page.request)).length;
    await page.goto('/sign-in', { waitUntil: 'commit' });

    await expect(button(page)).toBeDisabled();
    await field(page).fill('owner@example.com');
    await field(page).press('Enter');
    await button(page).click({ force: true });

    const describedBy = (await field(page).getAttribute('aria-describedby')) ?? '';
    expect(describedBy).not.toBe('');
    const region = page.locator(`[id="${describedBy.split(' ')[0] ?? ''}"]`);
    await expect(region).toHaveAttribute('role', 'status');
    await expect(page.locator('noscript')).toHaveCount(1);
    expect(await page.locator('noscript').textContent()).toContain('needs JavaScript');
    await expect(page).toHaveURL(/\/sign-in$/);
    expect(await linkRequestsSince(page, since)).toEqual([]);
  });
});

test('a valid address is sent, and the page says to check the email, with focus on that heading', async ({ page }) => {
  await openReady(page);
  const since = (await recordedRequests(page.request)).length;

  await field(page).fill('owner@example.com');
  await button(page).click();

  const heading = page.getByRole('heading', { level: 1, name: 'Check your email' });
  await expect(heading).toBeFocused();
  const main = page.getByRole('main');
  await expect(main).toContainText('owner@example.com');
  await expect(main).toContainText('15 minutes');
  await expect(main).toContainText('Open the link on this device, in this browser. It opens a new tab.');
  expect(await linkRequestsSince(page, since)).toEqual([{ email: 'owner@example.com' }]);
});

test('a 120-character address wraps at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const address = `${'a'.repeat(108)}@example.com`;
  expect(address).toHaveLength(120);
  await openReady(page);

  await field(page).fill(address);
  await button(page).click();

  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(address);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
});

test('“Use a different address” shows the form again, with the address and focus in the field', async ({ page }) => {
  await openReady(page);
  await field(page).fill('owner@example.com');
  await button(page).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();

  await page.getByRole('button', { name: 'Use a different address' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  await expect(field(page)).toHaveValue('owner@example.com');
  await expect(field(page)).toBeFocused();
});

test('an address the browser refuses is a field problem, and nothing is sent', async ({ page }) => {
  await openReady(page);
  const since = (await recordedRequests(page.request)).length;

  await field(page).fill('owner');
  await button(page).click();

  expect(await field(page).evaluate((input: HTMLInputElement) => input.validity.typeMismatch)).toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  expect(await linkRequestsSince(page, since)).toEqual([]);
});

test('an address only the API refuses is shown on the field, with focus in it', async ({ page }) => {
  await openReady(page);

  await field(page).fill('owner@localhost');
  await button(page).click();

  const region = page.getByRole('status');
  await expect(region).toHaveText('Use a full email address, like name@example.com.');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(field(page)).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
});

// Impeccable audit (add-owner-login tasks 5.2): white on the bright orange is 3.56:1.
for (const setup of themeSetups) {
  test(`${setup.name}: the button's label has at least 4.5:1 contrast`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: setup.system });
    if (setup.chosen !== undefined) await chooseTheme(context, setup.chosen);
    await openReady(page);

    const colour = await button(page).evaluate((el) => getComputedStyle(el).color);
    const background = await backgroundOf(button(page));
    expect(contrast(colour, background), `${colour} on ${background}`).toBeGreaterThanOrEqual(4.5);
  });
}

test('at 1280 px there is no rail, no Theme button and no Account button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openReady(page);

  await expect(page.getByRole('navigation', { name: 'Studio' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Theme|Account/ })).toHaveCount(0);
});

test('the first response has the cookie’s dark theme', async ({ request }) => {
  const res = await request.get('/sign-in', { headers: { Cookie: 'theme=dark' } });

  expect(res.status()).toBe(200);
  expect(/<html\b[^>]*>/.exec(await res.text())?.[0]).toContain('data-theme="dark"');
});

// Task 1.1: WebKit refuses a Secure cookie over plain HTTP, even on 127.0.0.1, so Safari would
// look signed in and then show the form again. Next sets X-Forwarded-Proto from the socket
// unless a proxy sent one, so the HTTPS case is a request that says it came over HTTPS.
test.describe('the Safari note', () => {
  // Code review (2027-01-01): this server can't know the Wi-Fi server's name or port, so the note
  // names neither and points to the README.
  test('over plain HTTP it says to use npm run wifi and its Wi-Fi address, naming no host or port', async ({ page }) => {
    await page.goto('/sign-in');

    const note = page.getByRole('main').getByText(/Safari/);
    await expect(note).toBeVisible();
    await expect(note).toContainText('npm run wifi -w studio');
    await expect(note).toContainText('its Wi-Fi address (studio/README.md)');
    await expect(note).not.toContainText(':3002');
    await expect(note).not.toContainText('MacBook-Pro.local');
  });

  test('over HTTPS it doesn’t show', async ({ request }) => {
    const html = await (await request.get('/sign-in', { headers: { 'X-Forwarded-Proto': 'https' } })).text();

    expect(html).toContain('Email me a sign-in link');
    expect(html).not.toContain('Safari');
  });
});

// specs/studio-sign-in "Studio pages need a session" (add-owner-login design.md §8).
test('without the session cookie the list lands on a styled /sign-in, and the API is not asked', async ({ page }) => {
  const before = (await recordedRequests(page.request)).filter((recorded) => recorded.path.includes('/studio/')).length;

  await page.goto('/');

  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  // The primary colour, #c2410c: the stylesheet loaded (tasks 5.2 moved the button off #ea580c).
  await expect(button(page)).toHaveCSS('background-color', 'rgb(194, 65, 12)');
  const after = (await recordedRequests(page.request)).filter((recorded) => recorded.path.includes('/studio/')).length;
  expect(after).toBe(before);
});

test('without the session cookie an address the studio doesn’t have goes to /sign-in before any 404', async ({ page }) => {
  const res = await page.goto('/drafts');

  expect(res?.status()).toBe(200);
  await expect(page).toHaveURL(/\/sign-in$/);
});

// specs/studio-sign-in "Sign-in page failures" and "One sign-in request at a time" (tasks 3.6).
test.describe('when the link request fails or is slow', () => {
  test.afterEach(async ({ request }) => {
    await request.post(`${fakeApi}/actions/__reset`);
  });

  async function expectFailure(page: Page, message: string) {
    await expect(page.getByRole('status')).toHaveText(message);
    await expect(field(page)).toHaveValue('owner@example.com');
    await expect(field(page)).toBeFocused();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  }

  test('a 429 says how many minutes to wait, from Retry-After', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__sign-in?mode=429`);
    await openReady(page);
    await field(page).fill('owner@example.com');
    await button(page).click();
    await expectFailure(page, 'Too many sign-in emails. Try again in 9 minutes.');
  });

  test('a 503 says the email couldn’t be sent', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__sign-in?mode=503`);
    await openReady(page);
    await field(page).fill('owner@example.com');
    await button(page).click();
    await expectFailure(page, "Couldn't send the sign-in email. Try again later.");
  });

  test('an API that can’t be reached says the same', async ({ page }) => {
    await page.goto(`${servers.unreachable}/sign-in`);
    await expect(button(page)).toBeEnabled();
    await field(page).fill('owner@example.com');
    await button(page).click();
    await expectFailure(page, "Couldn't send the sign-in email. Try again later.");
  });

  test('while held, a double click, Enter and another submit send one request; the button says Sending… and keeps focus', async ({ page, request }) => {
    await request.post(`${fakeApi}/actions/__sign-in?mode=hold`);
    await openReady(page);
    const since = (await recordedRequests(page.request)).length;
    await field(page).fill('owner@example.com');

    await button(page).dblclick();
    const sending = page.getByRole('button', { name: 'Sending…' });
    await expect(sending).toHaveAttribute('aria-disabled', 'true');
    await expect(sending).toBeFocused();
    await expect(page.getByRole('status')).toHaveText('Sending…');
    await sending.press('Enter');
    await page.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
    await expect(sending).toBeFocused();
    await expect.poll(() => linkRequestsSince(page, since)).toHaveLength(1);

    await request.post(`${fakeApi}/actions/__sign-in-release`);
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();
    // An action queued behind the first would run now; give it the chance to be sent.
    await page.waitForLoadState('networkidle');
    expect(await linkRequestsSince(page, since)).toHaveLength(1);
    await expect(page.getByRole('status')).toHaveCount(0);
  });
});
