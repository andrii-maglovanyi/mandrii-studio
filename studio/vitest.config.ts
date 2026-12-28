import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Playwright's page tests live in e2e/ and run separately.
    include: ['src/**/*.test.ts'],
    // Not London, and behind UTC, so a date shown in the server's time zone gives the wrong day.
    env: { TZ: 'America/Los_Angeles' },
  },
});
