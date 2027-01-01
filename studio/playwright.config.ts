import { defineConfig } from '@playwright/test';
import { signedInState } from './e2e/session.ts';

// The page tests run against the production build (`next build` first; `npm test -w studio`
// does both). They run on two workers (speed-up-test-runs design.md §4). Each worker's slot
// has its own fake API and four studio servers, started with the studio's own `npm run start`:
// one each pointing at the fake API, at its empty variant, at a port where nothing listens,
// and at its stateful actions list. Tests read their fake API's request log and change its
// actions list, so no other worker may share them. Slot n uses fake API 4020 + n and studio
// servers 3200 + 4n to 3203 + 4n: 4020-4021 and 3200-3207. A fifth, with STUDIO_HOST set, is 3210 + n.
// The Wi-Fi server's live test has 3208 and 3209.
export const workers = 2;

/** One slot's addresses. */
export function slotServers(slot: number) {
  const fakeApiPort = 4020 + slot;
  const first = 3200 + 4 * slot;
  return {
    fakeApiPort,
    fakeApi: `http://127.0.0.1:${String(fakeApiPort)}`,
    servers: {
      /** Most tests: the fake API's posts. */
      posts: `http://127.0.0.1:${String(first)}`,
      /** An API with no posts. */
      empty: `http://127.0.0.1:${String(first + 1)}`,
      /** An API that can't be reached. */
      unreachable: `http://127.0.0.1:${String(first + 2)}`,
      /** The fake API's stateful list, for row actions, with SITE_URL set. */
      actions: `http://127.0.0.1:${String(first + 3)}`,
      /** The fake API's posts, with STUDIO_HOST=MacBook-Pro.local (add-owner-login design.md §8). Raw requests only: it redirects navigations. */
      named: `http://127.0.0.1:${String(3210 + slot)}`,
    },
  };
}

/**
 * This process's addresses. Playwright 1.66.1 loads this config again in each worker, with
 * TEST_PARALLEL_INDEX set, so `fakeApi`, `servers` and `use.baseURL` are the worker's own.
 * The main process has no index and uses slot 0's only to list servers. The isolation
 * project (e2e/isolation.test.ts) fails if a Playwright upgrade changes this.
 */
const slot = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
// Only `workers` slots have servers: a run with more (--workers=3) would reach ports nobody started.
if (slot >= workers) throw new Error(`The studio page tests have servers for ${String(workers)} workers; run them with --workers=${String(workers)} or fewer.`);
export const { fakeApi, servers } = slotServers(slot);

/** The public site's address the actions servers link to (View on site). */
export const siteUrl = 'http://127.0.0.1:3901';

function studioStart(port: string, apiUrl: string, extraEnv: Record<string, string> = {}) {
  return {
    command: 'npm run start',
    // Ready when Next says so: the unreachable server answers 500 everywhere, so a URL check would fail.
    wait: { stdout: /Ready in/ },
    env: { PORT: port, API_URL: apiUrl, NEXT_TELEMETRY_DISABLED: '1', ...extraEnv },
    reuseExistingServer: false,
  };
}

/** A slot's fake API and its four studio servers. */
function slotWebServers(n: number) {
  const { fakeApiPort, fakeApi: api, servers: studio } = slotServers(n);
  const port = (url: string) => new URL(url).port;
  return [
    {
      command: `node e2e/fake-api.ts ${String(fakeApiPort)}`,
      wait: { stdout: new RegExp(`fake API listening on ${String(fakeApiPort)}`) },
      reuseExistingServer: false,
    },
    studioStart(port(studio.posts), api),
    studioStart(port(studio.empty), `${api}/empty`),
    // Nothing listens on 4029.
    studioStart(port(studio.unreachable), 'http://127.0.0.1:4029'),
    studioStart(port(studio.actions), `${api}/actions`, { SITE_URL: siteUrl }),
    studioStart(port(studio.named), api, { STUDIO_HOST: 'MacBook-Pro.local' }),
  ];
}

export default defineConfig({
  testDir: 'e2e',
  // A file's tests run in order on one worker; files are shared between the workers.
  fullyParallel: false,
  workers,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'list' : 'line',
  // Every test is signed in; the sign-in tests start from an empty context (add-owner-login design.md §14).
  use: { baseURL: servers.posts, storageState: signedInState },
  projects: [
    // Runs first, on both workers at once: proves they can't see each other's requests.
    { name: 'isolation', testMatch: 'isolation.test.ts', use: { browserName: 'chromium' } },
    { name: 'chromium', testIgnore: 'isolation.test.ts', dependencies: ['isolation'], use: { browserName: 'chromium' } },
  ],
  webServer: Array.from({ length: workers }, (_, n) => slotWebServers(n)).flat(),
});
