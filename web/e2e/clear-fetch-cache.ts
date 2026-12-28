// Deletes Next's data cache before a `next start` in the page tests, so no earlier run's
// API answers are served. It lives on disk and survives restarts.
import { rm } from 'node:fs/promises';

await rm(new URL('../.next/cache/fetch-cache', import.meta.url), { recursive: true, force: true });
