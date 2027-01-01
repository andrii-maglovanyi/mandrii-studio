import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { openList } from './list-page.ts';
import { bearer } from './session.ts';

// Sign out (add-owner-login specs/studio-sign-in "Sign out", design.md §7, §10). Each test signs
// out its own context only; the fake API's session stays valid for the others.
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});

const accountButton = (page: Page) => page.getByRole('button', { name: /^Account/ }).filter({ visible: true });

async function chooseSignOut(page: Page) {
  await accountButton(page).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}

async function signOuts(page: Page): Promise<string[]> {
  return (await (await page.request.get(`${fakeApi}/__sign-outs`)).json()) as string[];
}

async function sessionCookie(context: BrowserContext) {
  return (await context.cookies()).find((cookie) => cookie.name === '__Host-session');
}

async function expectSignedOut(page: Page, context: BrowserContext) {
  await expect(page).toHaveURL(/\/sign-in\?signed-out=1$/);
  await expect(page.getByRole('main').getByText('Signed out.')).toBeVisible();
  expect(await sessionCookie(context)).toBeUndefined();
}

for (const [name, viewport] of [
  ['on a laptop', { width: 1280, height: 800 }],
  ['on a phone', { width: 375, height: 812 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport, reducedMotion: 'reduce' });

    test('Sign out ends the session in the API, expires the cookie with Secure and Path=/, and says so', async ({ page, context }) => {
      await openList(page);
      expect(await sessionCookie(context)).toBeDefined();
      const action = page.waitForResponse((response) => response.request().method() === 'POST');

      await chooseSignOut(page);

      const setCookie = (await (await action).headersArray()).filter((header) => header.name.toLowerCase() === 'set-cookie').map((header) => header.value);
      const expired = setCookie.find((value) => value.startsWith('__Host-session='));
      expect(expired).toBeDefined();
      expect(expired).toMatch(/^__Host-session=;/);
      expect(expired).toMatch(/;\s*Secure/i);
      expect(expired).toMatch(/;\s*Path=\/(;|$)/i);
      expect(expired).toMatch(/;\s*(Max-Age=0|Expires=Thu, 01 Jan 1970)/i);
      await expectSignedOut(page, context);
      expect(await signOuts(page)).toEqual([bearer.authorization]);
    });
  });
}

test.describe('while the API holds the sign-out', () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

  test('the Account button is busy, a second choice sends nothing, and the release signs out', async ({ page, context, request }) => {
    await request.post(`${fakeApi}/actions/__sign-out?mode=hold`);
    await openList(page);

    await chooseSignOut(page);

    const busy = page.getByRole('button', { name: 'Account, signing out…' });
    await expect(busy).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => signOuts(page)).toHaveLength(1);
    await busy.click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await request.post(`${fakeApi}/actions/__sign-out-release`);
    await expectSignedOut(page, context);
    expect(await signOuts(page)).toHaveLength(1);
  });

  test('held past 2 seconds, the cookie still goes', async ({ page, context, request }) => {
    await request.post(`${fakeApi}/actions/__sign-out?mode=hold`);
    await openList(page);

    await chooseSignOut(page);

    await expectSignedOut(page, context);
  });
});

test('with the API unreachable, the cookie still goes', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${servers.unreachable}/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("The posts couldn't be loaded");

  await chooseSignOut(page);

  await expectSignedOut(page, context);
});

test('the sign-in page’s note depends only on the parameter', async ({ page }) => {
  await page.goto('/sign-in?signed-out=https://evil.example');

  await expect(page.getByRole('main').getByText('Signed out.')).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain('evil.example');
});
