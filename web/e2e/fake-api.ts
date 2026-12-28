// A stand-in for the API's public routes, for the page tests. Run with Node's type
// stripping: `node e2e/fake-api.ts <port>`. It answers from fixtures.ts and never changes
// state between tests, because Next's data cache would serve an earlier answer anyway:
// each scenario is chosen by URL. The one exception is `changingPosts`, whose answer
// changes after the first request, on purpose. Every request except GET /__requests is recorded there.
import { createServer, type ServerResponse } from 'node:http';
import { changingPosts, emptyPage, failingCursor, pages, posts, secretDetail } from './fixtures.ts';

export interface RecordedRequest {
  method: string;
  path: string;
  query: string;
}

const port = Number(process.argv[2] ?? 4010);
const requests: RecordedRequest[] = [];

function json(res: ServerResponse, status: number, body: unknown, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(JSON.stringify(body));
}

function problem(res: ServerResponse, status: number, title: string) {
  json(res, status, { type: 'about:blank', title, status, detail: secretDetail }, 'application/problem+json');
}

function lookup<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

function listPosts(res: ServerResponse, query: URLSearchParams) {
  // Like the API: only `cursor` (once), anything else is 400.
  const names = [...query.keys()];
  if (names.some((name) => name !== 'cursor') || names.length > 1) return problem(res, 400, 'Bad Request');
  const cursor = query.get('cursor') ?? '';
  if (cursor === failingCursor) return problem(res, 500, 'Internal Server Error');
  const page = lookup(pages, cursor);
  if (page === undefined) return problem(res, 400, 'Bad Request');
  json(res, 200, page);
}

const answered = new Set<string>();

function getPost(res: ServerResponse, slug: string) {
  if (slug.length > 100) return problem(res, 414, 'URI Too Long');
  const changing = lookup(changingPosts, slug);
  if (changing !== undefined) {
    const first = !answered.has(slug);
    answered.add(slug);
    if (first) return json(res, 200, changing.first);
    if (changing.later === 404) return problem(res, 404, 'Not Found');
    if (changing.later === 500) return problem(res, 500, 'Internal Server Error');
    return json(res, 200, changing.later);
  }
  const post = lookup(posts, slug);
  if (post === undefined) return problem(res, 404, 'Not Found');
  json(res, 200, post);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
  const method = req.method ?? 'GET';
  if (method === 'GET' && url.pathname === '/__requests') return json(res, 200, requests);
  requests.push({ method, path: url.pathname, query: url.search });

  // `/empty/...` is a second API with no posts, so one process serves both scenarios.
  const empty = url.pathname.startsWith('/empty/');
  const path = empty ? url.pathname.slice('/empty'.length) : url.pathname;

  if (method !== 'GET') return problem(res, 405, 'Method Not Allowed');
  if (path === '/posts') return empty ? json(res, 200, emptyPage) : listPosts(res, url.searchParams);
  if (path.startsWith('/posts/')) return getPost(res, decodeURIComponent(path.slice('/posts/'.length)));
  problem(res, 404, 'Not Found');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`fake API listening on ${port}`);
});
