import { expect, test } from '@playwright/test';
import { fakeApiPort, servers } from '../playwright.config.ts';

test('every Next server answers and the fake API records requests', async ({ request }) => {
  for (const base of Object.values(servers)) {
    const res = await request.get(`${base}/`);
    expect(res.status(), base).toBeGreaterThanOrEqual(200);
  }

  const res = await request.get(`http://127.0.0.1:${fakeApiPort}/__requests`);
  expect(res.ok()).toBe(true);
  expect(Array.isArray(await res.json())).toBe(true);
});
