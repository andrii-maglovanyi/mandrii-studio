// A stand-in for the API's GET /studio/posts, for the page tests. Run with Node's type
// stripping: `node e2e/fake-api.ts <port>`. It checks what the studio sends more strictly
// than the API (it also rejects `limit`, which the studio never sends), answers canned
// pages from fixtures.ts, and never changes state. Every request except GET /__requests
// is recorded there.
import { createServer, type ServerResponse } from 'node:http';
import type { StudioPostSummary } from '@mandrii/api-client';
import { counts, defaultCounts, emptyPage, failingCountsSearch, failingTag, pages, posts, recentPosts, recentTag, secretDetail, staleCursor } from './fixtures.ts';

export interface RecordedRequest {
  method: string;
  path: string;
  query: string;
}

const port = Number(process.argv[2] ?? 4020);
const requests: RecordedRequest[] = [];

const allowed: Record<string, (value: string) => boolean> = {
  status: (value) => value === 'draft' || value === 'published',
  // The contract also allows updatedAt, createdAt and publishedAt; the studio never sends them.
  sort: (value) => value === 'date' || value === 'title',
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

/** A delay from `?ms=`: whole milliseconds from 0 to 10 s, so no request can set an endless timer; anything else is 0. */
function delayFrom(url: URL): number {
  const ms = Number(url.searchParams.get('ms') ?? 0);
  // An explicit range check (NaN fails it too), which CodeQL recognises as a bound.
  if (!(ms >= 0 && ms <= 10_000)) return 0;
  return Math.trunc(ms);
}

/** POST /__list-delay?ms=… holds every GET /studio/posts answer of the main API this long (search races); 0 by default. */
let listDelayMs = 0;

async function listPosts(res: ServerResponse, query: URLSearchParams, empty: boolean) {
  if (listDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, listDelayMs));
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

// The `/actions/...` API keeps a small list that row actions change, for the action
// tests (upgrade-studio-post-list design.md §10). POST /__reset restores it. A post's
// failure mode, set with POST /__fail?id=…&mode=500|404|hang, applies to its next
// actions; POST /__delay?ms=… delays every action's answer. POST /__add-zebra adds the
// published post Zebra, for tests that need a fourth post.
const initial = (): StudioPostSummary[] => [
  { ...posts.plans, title: 'Plans' },
  { ...posts.hello },
  { ...posts.untitledDraft },
];
let store = initial();
const failures = new Map<string, string>();
let delayMs = 0;

function actionCounts() {
  return {
    draft: store.filter((post) => post.status === 'draft').length,
    published: store.filter((post) => post.status === 'published').length,
  };
}

async function action(res: ServerResponse, method: string, path: string) {
  const match = /^\/studio\/posts\/([^/]+)(\/publication)?$/.exec(path);
  if (match === null) return problem(res, 404, 'Not Found');
  const [, id, publication] = match;
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  const mode = failures.get(id ?? '');
  if (mode === 'hang') return; // Never answers; the studio's timeout gives up.
  if (mode === '500') return problem(res, 500, 'Internal Server Error');
  // '404': the post was deleted elsewhere, just before this action.
  if (mode === '404') store = store.filter((candidate) => candidate.id !== id);
  const post = store.find((candidate) => candidate.id === id);
  if (post === undefined) return problem(res, 404, 'Not Found');
  if (publication !== undefined && method === 'PUT') {
    // As the API: a first publication date is kept, and both actions set the update time.
    const at = new Date().toISOString();
    post.status = 'published';
    post.publishedAt ??= at;
    post.updatedAt = at;
    return json(res, 200, { ...post, body: '' });
  }
  if (publication !== undefined && method === 'DELETE') Object.assign(post, { status: 'draft', updatedAt: new Date().toISOString() });
  else if (method === 'DELETE') store = store.filter((candidate) => candidate !== post);
  else return problem(res, 405, 'Method Not Allowed');
  res.writeHead(204).end();
}

function actionsApi(res: ServerResponse, method: string, url: URL, path: string) {
  if (method === 'POST' && path === '/__reset') {
    store = initial();
    failures.clear();
    delayMs = 0;
    return json(res, 200, {});
  }
  if (method === 'POST' && path === '/__fail') {
    failures.set(url.searchParams.get('id') ?? '', url.searchParams.get('mode') ?? '500');
    return json(res, 200, {});
  }
  if (method === 'POST' && path === '/__add-zebra') {
    if (!store.some((post) => post.id === posts.zebra.id)) store.push({ ...posts.zebra });
    return json(res, 200, {});
  }
  if (method === 'POST' && path === '/__delay') {
    delayMs = delayFrom(url);
    return json(res, 200, {});
  }
  if (method === 'GET' && path === '/studio/posts') {
    const status = url.searchParams.get('status');
    return json(res, 200, { items: store.filter((post) => status === null || post.status === status), nextCursor: null });
  }
  if (method === 'GET' && path === '/studio/posts/counts') return json(res, 200, actionCounts());
  void action(res, method, path);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
  const method = req.method ?? 'GET';
  if (method === 'GET' && url.pathname === '/__requests') return json(res, 200, requests);
  if (method === 'POST' && url.pathname === '/__list-delay') {
    listDelayMs = delayFrom(url);
    return json(res, 200, {});
  }
  requests.push({ method, path: url.pathname, query: url.search });

  // `/empty/...` is a second API with no posts, so one process serves both scenarios.
  if (url.pathname.startsWith('/actions/')) return actionsApi(res, method, url, url.pathname.slice('/actions'.length));

  const empty = url.pathname.startsWith('/empty/');
  const path = empty ? url.pathname.slice('/empty'.length) : url.pathname;

  if (method !== 'GET') return problem(res, 405, 'Method Not Allowed');
  if (path === '/studio/posts') return void listPosts(res, url.searchParams, empty);
  if (path === '/studio/posts/counts') return countPosts(res, url.searchParams, empty);
  problem(res, 404, 'Not Found');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`fake API listening on ${port}`);
});
