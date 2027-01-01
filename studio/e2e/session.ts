// The owner's session in the page tests (add-owner-login design.md §14). The fake API
// answers /studio/* only with this token, so every page test also proves the studio
// forwards the cookie's token. Playwright's `use.storageState` gives every test the cookie.

/** The one token the fake API accepts. */
export const testSessionToken = 'studio-page-test-session-token';

/** The headers a direct request to the fake API's /studio/* sends. */
export const bearer = { authorization: `Bearer ${testSessionToken}` };

/** The cookie as a `Cookie` header, for tests that send their own. */
export const sessionCookieHeader = `__Host-session=${testSessionToken}`;

/**
 * The storage state with the session cookie. Cookies ignore the port, so every studio
 * server on 127.0.0.1 gets it. Chromium keeps a Secure cookie on http://127.0.0.1 (task 1.1).
 */
export const signedInState = {
  cookies: [
    {
      name: '__Host-session',
      value: testSessionToken,
      domain: '127.0.0.1',
      path: '/',
      expires: -1,
      httpOnly: true,
      secure: true,
      sameSite: 'Lax' as const,
    },
  ],
  origins: [],
};
