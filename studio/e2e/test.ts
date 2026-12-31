// Every studio page test imports `test` from here (speed-up-test-runs design.md §4).
// A file or group picks its studio server with `test.use({ server: 'actions' })`, and `baseURL`
// is that server's address, so relative paths such as page.goto('/') reach it.
import { test as base } from '@playwright/test';
import { servers } from '../playwright.config.ts';

export type Server = keyof typeof servers;

export const test = base.extend<{ server: Server }>({
  server: ['posts', { option: true }],
  baseURL: async ({ server }, provide) => {
    await provide(servers[server]);
  },
});
