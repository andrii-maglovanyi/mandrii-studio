import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Test files share one test database, and a TRUNCATE in one file would
    // wipe another's rows, so files run one at a time (design.md §7).
    fileParallelism: false,
    globalSetup: ['./src/testing/global-setup.ts'],
  },
});
