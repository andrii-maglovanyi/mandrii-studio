import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type TestInfo } from '@playwright/test';
import { fakeApi } from '../playwright.config.ts';
import { listQueriesSince, recordedRequests } from './requests.ts';

// Proves the two workers can't see each other's requests (speed-up-test-runs design.md §4).
// Its own project, run before every other file: two tests at once, one per worker. Each loads
// the list with its own marker and then reads its own fake API's request log, which must hold
// that marker and not the other worker's. Shared servers, or a baseURL that sends worker 1 to
// worker 0's studio, fail it every time, not only when two files happen to collide. It also
// guards what the per-worker addresses rely on: that each worker loads this config again with
// its own TEST_PARALLEL_INDEX, as Playwright 1.66.1 does.
test.describe.configure({ mode: 'parallel' });

const markers = ['probe-0', 'probe-1'];
const workers = ['one worker', 'the other worker'];

/** Waits until both workers have reached this step; fails if the other never does. */
async function barrier(testInfo: TestInfo, step: string) {
  // One folder per repetition and retry, so a later run never finds an earlier run's files.
  const run = `${String(testInfo.repeatEachIndex)}-${String(testInfo.retry)}`;
  const folder = join(testInfo.project.outputDir, 'isolation-barrier', run, step);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, String(testInfo.parallelIndex)), '');
  await expect
    .poll(async () => (await readdir(folder)).sort((a, b) => a.localeCompare(b)), {
      message: `both workers reach "${step}" at the same time`,
      timeout: 15_000,
    })
    .toEqual(['0', '1']);
}

for (const name of workers) {
  test(`${name} sees only its own requests`, async ({ page, request }, testInfo) => {
    // A run on one worker (--workers=1) has nothing to isolate.
    test.skip(testInfo.config.workers < 2, 'one worker: nothing to isolate');
    const own = `probe-${String(testInfo.parallelIndex)}`;
    const other = markers.find((candidate) => candidate !== own) ?? '';
    // Read before either worker loads anything, so both lists come after it in a shared log.
    const before = (await recordedRequests(request)).length;
    await barrier(testInfo, 'start');

    await page.goto(`/?q=${own}`);
    await expect(page.getByRole('searchbox', { name: 'Search posts' })).toHaveValue(own);
    await barrier(testInfo, 'loaded');

    const queries = await listQueriesSince(request, before);
    expect(queries, `${fakeApi} saw this worker's list`).toContain(`?q=${own}`);
    expect(queries, `${fakeApi} didn't see the other worker's list`).not.toContain(`?q=${other}`);
  });
}
