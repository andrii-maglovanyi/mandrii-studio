import { expect, test } from '@playwright/test';
import { fakeApiPort, servers } from '../playwright.config.ts';

test('every Next server answers as its API allows, and the fake API records requests', async ({ request }) => {
  const expected = { posts: 200, empty: 200, unreachable: 500 };
  for (const [name, base] of Object.entries(servers)) {
    const res = await request.get(`${base}/`);
    expect(res.status(), name).toBe(expected[name as keyof typeof expected]);
  }

  const res = await request.get(`http://127.0.0.1:${fakeApiPort}/__requests`);
  expect(res.ok()).toBe(true);
  expect(Array.isArray(await res.json())).toBe(true);
});
