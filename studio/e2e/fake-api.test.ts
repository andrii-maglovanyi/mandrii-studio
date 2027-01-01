import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { fakeApi } from '../playwright.config.ts';
import { posts } from './fixtures.ts';
import { actionRequestsSince, recordedRequests } from './requests.ts';
import { bearer } from './session.ts';

// The fake API's hold (speed-up-test-runs design.md §3): page tests hold the actions API's
// answers to check the page while it waits, then release them. No page here, only requests.
test.beforeEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__reset`);
});
test.afterEach(async ({ request }) => {
  await request.post(`${fakeApi}/actions/__release`);
});

const hello = `/studio/posts/${posts.hello.id}`;
const plans = `/studio/posts/${posts.plans.id}`;

/** The actions API's list of posts, with their statuses; it's never held. */
async function statuses(request: APIRequestContext) {
  const res = await request.get(`${fakeApi}/actions/studio/posts`, { headers: bearer });
  const { items } = (await res.json()) as { items: { title: string | null; status: string }[] };
  return Object.fromEntries(items.map((post) => [post.title ?? '(untitled)', post.status]));
}

/** Waits until the actions API has recorded these requests after the first `since`. */
async function arrived(request: APIRequestContext, since: number, expected: string[]) {
  await expect.poll(() => actionRequestsSince(request, since)).toEqual(expected);
}

test('a held action is handled only when released', async ({ request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  const since = (await recordedRequests(request)).length;

  const unpublish = request.delete(`${fakeApi}/actions${hello}/publication`, { headers: bearer });
  await arrived(request, since, [`DELETE ${hello}/publication`]);
  expect((await statuses(request)).Hello).toBe('published');

  await request.post(`${fakeApi}/actions/__release`);
  expect((await unpublish).status()).toBe(204);
  expect((await statuses(request)).Hello).toBe('draft');
});

test('release handles held actions one at a time in arrival order, and answers after the last', async ({ request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  const since = (await recordedRequests(request)).length;
  const answered: string[] = [];
  const track = (name: string, response: Promise<APIResponse>) =>
    response.then((res) => {
      answered.push(`${name} ${String(res.status())}`);
    });

  // Publish, then delete: in this order both succeed; the other way, Publish finds no post.
  const publish = track('publish', request.put(`${fakeApi}/actions${plans}/publication`, { headers: bearer }));
  await arrived(request, since, [`PUT ${plans}/publication`]);
  const remove = track('delete', request.delete(`${fakeApi}/actions${plans}`, { headers: bearer }));
  await arrived(request, since, [`PUT ${plans}/publication`, `DELETE ${plans}`]);

  await request.post(`${fakeApi}/actions/__release`);
  await Promise.all([publish, remove]);

  expect(answered).toEqual(['publish 200', 'delete 204']);
  expect(await statuses(request)).not.toHaveProperty('Plans');
});

test('release with nothing held answers 200, and can be called twice', async ({ request }) => {
  expect((await request.post(`${fakeApi}/actions/__release`)).status()).toBe(200);
  expect((await request.post(`${fakeApi}/actions/__release`)).status()).toBe(200);
});

test('reset closes a held action without handling it, so it never changes the restored posts', async ({ request }) => {
  await request.post(`${fakeApi}/actions/__hold`);
  const since = (await recordedRequests(request)).length;
  // Settled at once either way, so its rejection is never unhandled.
  const remove = request.delete(`${fakeApi}/actions${hello}`, { headers: bearer }).then(
    (res) => `answered ${String(res.status())}`,
    () => 'closed',
  );
  await arrived(request, since, [`DELETE ${hello}`]);

  await request.post(`${fakeApi}/actions/__reset`);

  expect(await remove).toBe('closed');
  await request.post(`${fakeApi}/actions/__release`);
  expect(await statuses(request)).toEqual({ Plans: 'draft', Hello: 'published', '(untitled)': 'draft' });
});

test.describe('the list hold', () => {
  test.afterEach(async ({ request }) => {
    await request.post(`${fakeApi}/__list-release`);
  });

  /** Releases the held lists; resolves to how many it released. */
  async function releaseLists(request: APIRequestContext) {
    const res = await request.post(`${fakeApi}/__list-release`);
    expect(res.status()).toBe(200);
    return ((await res.json()) as { released: number }).released;
  }

  test('a held GET /studio/posts is answered only when released, after any before it', async ({ request }) => {
    await request.post(`${fakeApi}/__list-hold`);
    const since = (await recordedRequests(request)).length;
    const answered: string[] = [];
    const list = (query: string) =>
      request.get(`${fakeApi}/studio/posts${query}`, { headers: bearer }).then((res) => {
        answered.push(`${query} ${String(res.status())}`);
      });

    const drafts = list('?status=draft');
    await expect.poll(async () => (await recordedRequests(request)).length).toBe(since + 1);
    const published = list('?status=published');
    await expect.poll(async () => (await recordedRequests(request)).length).toBe(since + 2);
    expect(answered).toEqual([]);

    expect(await releaseLists(request)).toBe(2);
    await Promise.all([drafts, published]);
    expect(answered).toEqual(['?status=draft 200', '?status=published 200']);
  });

  test('release with no list held releases none', async ({ request }) => {
    expect(await releaseLists(request)).toBe(0);
  });
});

test.describe('a test that ends with an action still held', () => {
  // The held response resolves during the first test's afterEach release, which Playwright runs
  // before it disposes that test's request context, so the second test can still read it.
  test.describe.configure({ mode: 'serial' });
  let left: Promise<APIResponse> | undefined;

  test('leaves it held', async ({ request }) => {
    await request.post(`${fakeApi}/actions/__hold`);
    const since = (await recordedRequests(request)).length;
    left = request.delete(`${fakeApi}/actions${hello}/publication`, { headers: bearer });
    await arrived(request, since, [`DELETE ${hello}/publication`]);
  });

  test('has it answered by the cleanup release', async () => {
    expect((await left)?.status()).toBe(204);
  });
});

// Failure modes the editor's publication tests use (improve-studio-editor-usability tasks 6.1).
test('mode=bad-body publishes the post but answers 200 with a body that isn’t a post', async ({ request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=bad-body`);

  const res = await request.put(`${fakeApi}/actions${plans}/publication`, { headers: bearer });

  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({});
  expect((await statuses(request)).Plans).toBe('published');
});

test('once=1 fails the next such request only', async ({ request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500&route=get&once=1`);

  expect((await request.get(`${fakeApi}/actions${hello}`, { headers: bearer })).status()).toBe(500);
  expect((await request.get(`${fakeApi}/actions${hello}`, { headers: bearer })).status()).toBe(200);
});

test('route=get fails reading the post, and nothing else', async ({ request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=500&route=get`);

  expect((await request.get(`${fakeApi}/actions${hello}`, { headers: bearer })).status()).toBe(500);
  expect((await request.delete(`${fakeApi}/actions${hello}/publication`, { headers: bearer })).status()).toBe(204);
});

// The session (add-owner-login design.md §14): /studio/* only with the test token, on every
// API, checked after the /actions and /empty prefixes are stripped.
test.describe('the session check', () => {
  const apis = { main: '', empty: '/empty', actions: '/actions' };

  for (const [name, prefix] of Object.entries(apis)) {
    test(`the ${name} API answers /studio/* only with the test token`, async ({ request }) => {
      const url = `${fakeApi}${prefix}/studio/posts`;
      expect((await request.get(url, { headers: bearer })).status()).toBe(200);
      const refused: Record<string, string>[] = [{}, { authorization: 'Bearer another-token' }, { authorization: bearer.authorization.replace('Bearer', 'Basic') }];
      for (const headers of refused) {
        const res = await request.get(url, { headers });
        expect(res.status(), JSON.stringify(headers)).toBe(401);
        expect(res.headers()['content-type']).toMatch(/^application\/problem\+json/);
      }
    });
  }

  test('__end-session refuses the token on every API until __reset', async ({ request }) => {
    await request.post(`${fakeApi}/actions/__end-session`);
    for (const prefix of Object.values(apis)) {
      expect((await request.get(`${fakeApi}${prefix}/studio/posts`, { headers: bearer })).status(), prefix).toBe(401);
    }
    await request.post(`${fakeApi}/actions/__reset`);
    for (const prefix of Object.values(apis)) {
      expect((await request.get(`${fakeApi}${prefix}/studio/posts`, { headers: bearer })).status(), prefix).toBe(200);
    }
  });
});

// Second code review (2027-01-01): a sign-in after __end-session gets a new session, as with the
// real API, so a test can recover through a link instead of __reset.
test('after __end-session, a sign-in gives a new token that works while the old one stays refused', async ({ request }) => {
  await request.post(`${fakeApi}/actions/__end-session`);
  const res = await request.post(`${fakeApi}/auth/sessions`, { data: { token: `n${'0'.repeat(42)}` } });
  expect(res.status()).toBe(201);
  const { token } = (await res.json()) as { token: string };

  expect(token).not.toBe(bearer.authorization.slice('Bearer '.length));
  expect((await request.get(`${fakeApi}/actions/studio/posts`, { headers: { authorization: `Bearer ${token}` } })).status()).toBe(200);
  expect((await request.get(`${fakeApi}/actions/studio/posts`, { headers: bearer })).status()).toBe(401);
  await request.post(`${fakeApi}/actions/__reset`);
  expect((await request.get(`${fakeApi}/actions/studio/posts`, { headers: { authorization: `Bearer ${token}` } })).status()).toBe(401);
  expect((await request.get(`${fakeApi}/actions/studio/posts`, { headers: bearer })).status()).toBe(200);
});

// add-owner-login tasks 3.12: one named request answers 401, as if the session ended just then.
test('mode=401 refuses that request with 401 and leaves the rest alone', async ({ request }) => {
  await request.post(`${fakeApi}/actions/__fail?id=${posts.hello.id}&mode=401&route=tags`);
  await request.post(`${fakeApi}/actions/__fail?id=${posts.plans.id}&mode=401`);

  const tags = await request.put(`${fakeApi}/actions${hello}/tags`, { data: { tags: ['Go'] }, headers: bearer });
  expect(tags.status()).toBe(401);
  expect(tags.headers()['content-type']).toMatch(/^application\/problem\+json/);
  expect((await request.patch(`${fakeApi}/actions${hello}`, { data: { body: 'x' }, headers: bearer })).status()).toBe(200);
  expect((await request.put(`${fakeApi}/actions${plans}/publication`, { headers: bearer })).status()).toBe(401);
  expect((await statuses(request)).Plans).toBe('draft');
});
