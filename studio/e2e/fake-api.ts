// A stand-in for the API's GET /studio/posts, for the page tests. Run with Node's type
// stripping: `node e2e/fake-api.ts <port>`. It checks what the studio sends more strictly
// than the API (it also rejects `limit`, which the studio never sends), answers canned
// pages from fixtures.ts, and never changes state. Every request except GET /__requests
// is recorded there.
import { createServer, type ServerResponse } from 'node:http';
import { counts, defaultCounts, emptyPage, failingCountsSearch, failingTag, pages, recentPosts, recentTag, secretDetail, staleCursor } from './fixtures.ts';

export interface RecordedRequest {
  method: string;
  path: string;
  query: string;
}

const port = Number(process.argv[2] ?? 4020);
const requests: RecordedRequest[] = [];

const allowed: Record<string, (value: string) => boolean> = {
  status: (value) => value === 'draft' || value === 'published',
  sort: (value) => value === 'updatedAt' || value === 'createdAt' || value === 'publishedAt' || value === 'title',
  order: (value) => value === 'desc' || value === 'asc',
  tag: (value) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 100,
  // The contract's pattern: not blank, no NUL, at most 100 characters.
  q: (value) => value.trim() !== '' && !value.includes('\u0000') && [...value].length <= 100,
  // Opaque to the studio; any non-empty value up to the API's limit.
  cursor: (value) => value.length <= 2048,
};

function json(res: ServerResponse, status: number, body: unknown, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(JSON.stringify(body));
}

function problem(res: ServerResponse, status: number, title: string) {
  json(res, status, { type: 'about:blank', title, status, detail: secretDetail }, 'application/problem+json');
}

function isValid(query: URLSearchParams, only?: string[]) {
  const names = [...query.keys()];
  if (only !== undefined && names.some((name) => !only.includes(name))) return false;
  if (new Set(names).size !== names.length) return false;
  return names.every((name) => {
    const check = Object.hasOwn(allowed, name) ? allowed[name] : undefined;
    const value = query.get(name) ?? '';
    return check !== undefined && value !== '' && check(value);
  });
}

function listPosts(res: ServerResponse, query: URLSearchParams, empty: boolean) {
  if (!isValid(query)) return problem(res, 400, 'Bad Request');
  if (query.get('tag') === failingTag) return problem(res, 500, 'Internal Server Error');
  if (query.get('cursor') === staleCursor) return problem(res, 400, 'Bad Request');
  if (empty) return json(res, 200, emptyPage);
  if (query.get('tag') === recentTag) return json(res, 200, { items: recentPosts(Date.now()), nextCursor: null });
  query.sort();
  const key = query.toString();
  json(res, 200, Object.hasOwn(pages, key) ? pages[key as keyof typeof pages] : emptyPage);
}

function countPosts(res: ServerResponse, query: URLSearchParams, empty: boolean) {
  if (!isValid(query, ['tag', 'q'])) return problem(res, 400, 'Bad Request');
  if (query.get('q') === failingCountsSearch) return problem(res, 500, 'Internal Server Error');
  if (empty) return json(res, 200, { draft: 0, published: 0 });
  query.sort();
  const key = query.toString();
  json(res, 200, Object.hasOwn(counts, key) ? counts[key as keyof typeof counts] : defaultCounts);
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
  if (path === '/studio/posts') return listPosts(res, url.searchParams, empty);
  if (path === '/studio/posts/counts') return countPosts(res, url.searchParams, empty);
  problem(res, 404, 'Not Found');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`fake API listening on ${port}`);
});
