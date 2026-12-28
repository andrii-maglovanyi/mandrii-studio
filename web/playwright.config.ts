import { defineConfig } from '@playwright/test';

// The page tests run against the production build (`next build` first; `npm test -w web`
// does both). One fake API serves every scenario; three `next start` servers point at it,
// at its empty variant, and at a port where nothing listens.
export const fakeApiPort = 4010;
export const servers = {
  /** Most tests: the fake API's posts. */
  posts: 'http://127.0.0.1:3100',
  /** An API with no posts. */
  empty: 'http://127.0.0.1:3101',
  /** An API that can't be reached. */
  unreachable: 'http://127.0.0.1:3102',
};

function nextStart(port: number, apiUrl: string) {
  return {
    command: `node e2e/clear-fetch-cache.ts && next start --port ${port} --hostname 127.0.0.1`,
    // Ready when Next says so: the unreachable server answers 500 everywhere, so a URL check would fail.
    wait: { stdout: /Ready in/ },
    env: { API_URL: apiUrl, NEXT_TELEMETRY_DISABLED: '1' },
    reuseExistingServer: false,
  };
}

export default defineConfig({
  testDir: 'e2e',
  // One worker, no retries: tests read the fake API's shared request log (/__requests),
  // and each relies on its own fixtures being requested by no other test.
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
    nextStart(3100, `http://127.0.0.1:${fakeApiPort}`),
    nextStart(3101, `http://127.0.0.1:${fakeApiPort}/empty`),
    nextStart(3102, 'http://127.0.0.1:4019'),
  ],
});
