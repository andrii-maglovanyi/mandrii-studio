import { expect, test, type APIRequestContext } from '@playwright/test';

// A crawler Next doesn't recognise as a bot (Threads, Substack, Bluesky are not on its list).
const crawler = { 'user-agent': 'ExampleCrawler/1.0' };

/** The raw HTML's <head>, as a crawler that runs no JavaScript reads it. */
async function headOf(request: APIRequestContext, path: string) {
  const res = await request.get(path, { headers: crawler });
  const html = await res.text();
  const head = /<head>([\s\S]*?)<\/head>/.exec(html)?.[1] ?? '';
  return { status: res.status(), head };
}

function titleIn(head: string) {
  return /<title>([^<]*)<\/title>/.exec(head)?.[1];
}

function metaIn(head: string, property: string) {
  return new RegExp(`<meta property="${property}" content="([^"]*)"`).exec(head)?.[1];
}

test('a post page has its title and Open Graph tags in <head> on its first request', async ({ request }) => {
  const { status, head } = await headOf(request, '/posts/link-preview');

  expect(status).toBe(200);
  expect(titleIn(head)).toBe('Link preview · Mandrii');
  expect(metaIn(head, 'og:title')).toBe('Link preview');
  expect(metaIn(head, 'og:type')).toBe('article');
  expect(metaIn(head, 'article:published_time')).toBe('2026-12-26T08:30:00.000Z');
});

test('the home page is titled Mandrii', async ({ request }) => {
  const { head } = await headOf(request, '/');

  expect(titleIn(head)).toBe('Mandrii');
});

test("a post the API doesn't have keeps the site title, not a post's", async ({ request }) => {
  const { status, head } = await headOf(request, '/posts/nope');

  expect(status).toBe(404);
  expect(titleIn(head)).toBe('Mandrii');
});
