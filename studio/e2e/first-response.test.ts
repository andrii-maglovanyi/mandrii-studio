import { expect, test, type APIRequestContext } from '@playwright/test';
import { servers } from '../playwright.config.ts';
import { sessionCookieHeader } from './session.ts';

// The theme is in the HTML itself (add-studio-theme-toggle design.md §1): these read the raw
// response, so no script can have corrected it.

async function openingHtmlTag(request: APIRequestContext, url: string, cookie: string) {
  const res = await request.get(url, { headers: { Cookie: `${cookie}; ${sessionCookieHeader}` } });
  const tag = /<html\b[^>]*>/.exec(await res.text())?.[0];
  return { status: res.status(), tag };
}

for (const [cookie, attribute] of [
  ['theme=dark', 'data-theme="dark"'],
  ['theme=light', 'data-theme="light"'],
] as const) {
  test(`the list page with ${cookie} opens with ${attribute}`, async ({ request }) => {
    const { status, tag } = await openingHtmlTag(request, '/', cookie);

    expect(status).toBe(200);
    expect(tag).toContain(attribute);
  });
}

test('an unknown value gives no data-theme (System)', async ({ request }) => {
  const { status, tag } = await openingHtmlTag(request, '/', 'theme=blue');

  expect(status).toBe(200);
  expect(tag).toMatch(/^<html\b/);
  expect(tag).not.toContain('data-theme');
});

test('the 404 page with theme=dark opens with data-theme="dark"', async ({ request }) => {
  const { status, tag } = await openingHtmlTag(request, '/no-such-page', 'theme=dark');

  expect(status).toBe(404);
  expect(tag).toContain('data-theme="dark"');
});

// A page that throws while rendering gets Next's empty error shell (`<html id="__next_error__">`,
// no stylesheet, no content) and React draws the layout and error page from the payload, so
// nothing is painted before the script runs. The server still decides the theme: the layout's
// <html> in that payload carries it.
test('the error page with theme=light: the server-rendered layout carries data-theme="light"', async ({ request }) => {
  const res = await request.get(`${servers.unreachable}/`, { headers: { Cookie: `theme=light; ${sessionCookieHeader}` } });
  const body = await res.text();

  expect(res.status()).toBe(500);
  expect(body).toContain(String.raw`\"data-theme\":\"light\"`);
});
