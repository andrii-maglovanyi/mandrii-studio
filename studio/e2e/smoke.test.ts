import { expect, test } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';

test('every studio server answers /', async ({ request }) => {
  for (const [name, base] of Object.entries(servers)) {
    const res = await request.get(`${base}/`);
    expect(res.status(), name).toBeLessThan(600);
  }
});

test('the fake API records requests and rejects what the studio must not send', async ({ request }) => {
  const log = await request.get(`${fakeApi}/__requests`);
  expect(log.ok()).toBe(true);
  expect(Array.isArray(await log.json())).toBe(true);

  expect((await request.get(`${fakeApi}/studio/posts`)).status()).toBe(200);
  expect((await request.get(`${fakeApi}/studio/posts?limit=5`)).status()).toBe(400);
  expect((await request.get(`${fakeApi}/studio/posts?status=draft&status=draft`)).status()).toBe(400);
  expect((await request.get(`${fakeApi}/studio/posts?status=`)).status()).toBe(400);
});
