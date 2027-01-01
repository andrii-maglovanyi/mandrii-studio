import { expect, test } from '@playwright/test';
import { fakeApi, servers } from '../playwright.config.ts';
import { bearer } from './session.ts';

test('every studio server answers / as its API allows', async ({ request }) => {
  const expected = { posts: 200, empty: 200, unreachable: 500, actions: 200, named: 200 };
  for (const [name, base] of Object.entries(servers)) {
    const res = await request.get(`${base}/`);
    expect(res.status(), name).toBe(expected[name as keyof typeof expected]);
  }
});

test('the fake API records requests and rejects what the studio must not send', async ({ request }) => {
  const log = await request.get(`${fakeApi}/__requests`);
  expect(log.ok()).toBe(true);
  expect(Array.isArray(await log.json())).toBe(true);

  expect((await request.get(`${fakeApi}/studio/posts`, { headers: bearer })).status()).toBe(200);
  expect((await request.get(`${fakeApi}/studio/posts?limit=5`, { headers: bearer })).status()).toBe(400);
  expect((await request.get(`${fakeApi}/studio/posts?status=draft&status=draft`, { headers: bearer })).status()).toBe(400);
  expect((await request.get(`${fakeApi}/studio/posts?status=`, { headers: bearer })).status()).toBe(400);
});
