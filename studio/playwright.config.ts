import { defineConfig } from '@playwright/test';

// The page tests run against the production build (`next build` first; `npm test -w studio`
// does both). One fake API serves every scenario; three servers, started with the
// studio's own `npm run start`, point at it, at its empty variant, and at a port where
// nothing listens. The studio caches nothing, so test order doesn't matter, but tests
// read the fake API's shared request log, so they run one at a time.
export const fakeApiPort = 4020;
export const fakeApi = `http://127.0.0.1:${fakeApiPort}`;
export const servers = {
  /** Most tests: the fake API's posts. */
  posts: 'http://127.0.0.1:3200',
  /** An API with no posts. */
  empty: 'http://127.0.0.1:3201',
  /** An API that can't be reached. */
  unreachable: 'http://127.0.0.1:3202',
  /** The fake API's stateful list, for row actions, with SITE_URL set. */
  actions: 'http://127.0.0.1:3203',
};

/** The public site's address the actions server links to (View on site). */
export const siteUrl = 'http://127.0.0.1:3901';

function studioStart(port: number, apiUrl: string, extraEnv: Record<string, string> = {}) {
  return {
    command: 'npm run start',
    // Ready when Next says so: the unreachable server answers 500 everywhere, so a URL check would fail.
    wait: { stdout: /Ready in/ },
    env: { PORT: String(port), API_URL: apiUrl, NEXT_TELEMETRY_DISABLED: '1', ...extraEnv },
    reuseExistingServer: false,
  };
}

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'list' : 'line',
  use: { baseURL: servers.posts },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    {
      command: `node e2e/fake-api.ts ${fakeApiPort}`,
      wait: { stdout: new RegExp(`fake API listening on ${fakeApiPort}`) },
      reuseExistingServer: false,
    },
    studioStart(3200, fakeApi),
    studioStart(3201, `${fakeApi}/empty`),
    studioStart(3202, 'http://127.0.0.1:4029'),
    studioStart(3203, `${fakeApi}/actions`, { SITE_URL: siteUrl }),
  ],
});
