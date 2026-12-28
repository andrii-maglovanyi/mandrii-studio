import { expect, test } from '@playwright/test';
import { listQueriesSince, recordedRequests } from './requests.ts';

// A characterization test (design.md §8): reading searchParams already renders per
// request, and Next 16 doesn't cache fetch by default. Proven able to fail by wrapping
// the call in unstable_cache. `tag=fresh` is requested by no other test.
test('every load asks the API again', async ({ request }) => {
  const before = (await recordedRequests(request)).length;

  expect((await request.get('/?tag=fresh')).status()).toBe(200);
  expect((await request.get('/?tag=fresh')).status()).toBe(200);

  expect(await listQueriesSince(request, before)).toEqual(['?tag=fresh', '?tag=fresh']);
});
