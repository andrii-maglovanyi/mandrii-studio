// A stand-in for the API's GET /studio/posts, for the page tests. Run with Node's type
// stripping: `node e2e/fake-api.ts <port>`. It checks what the studio sends more strictly
// than the API (it also rejects `limit`, which the studio never sends), answers canned
// pages from fixtures.ts, and changes state only for its `/actions/` posts. Every request except GET /__requests,
// POST /__list-hold and POST /__list-release is recorded there, with its JSON body when it has one.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Post, StudioPostSummary } from '@mandrii/api-client';
import { dateSlug, normalizeTagName, slugify } from '@mandrii/slug';
import { bearer, testSessionToken } from './session.ts';
import { counts, defaultCounts, emptyPage, failingCountsSearch, failingTag, pages, posts, recentPosts, recentTag, secretDetail, staleCursor } from './fixtures.ts';

export interface RecordedRequest {
  method: string;
  path: string;
  query: string;
  /** The parsed JSON body of a request that sent one. */
  body?: unknown;
}

const port = Number(process.argv[2] ?? 4020);

// The session (add-owner-login design.md §14): every API answers /studio/* with 401 unless
// `Authorization` is the test token, checked after the /actions and /empty prefixes are
// stripped. POST /actions/__end-session refuses the token too, until POST /actions/__reset. A
// sign-in after it gets a new token, as from the real API, which works until __reset.
let sessionEnded = false;
let renewedToken: string | null = null;
let renewals = 0;
function signedIn(req: IncomingMessage): boolean {
  if (renewedToken !== null && req.headers.authorization === `Bearer ${renewedToken}`) return true;
  return !sessionEnded && req.headers.authorization === bearer.authorization;
}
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

/**
 * POST /__list-hold keeps every GET /studio/posts answer of the main and empty APIs back until
 * POST /__list-release answers them in arrival order and says how many it released (search races).
 */
let listHolding = false;
const heldLists: (() => void)[] = [];

function releaseLists(): number {
  listHolding = false;
  let released = 0;
  for (let next = heldLists.shift(); next !== undefined; next = heldLists.shift()) {
    next();
    released++;
  }
  return released;
}

function listPosts(res: ServerResponse, query: URLSearchParams, empty: boolean) {
  if (listHolding) {
    heldLists.push(() => answerList(res, query, empty));
    return;
  }
  answerList(res, query, empty);
}

function answerList(res: ServerResponse, query: URLSearchParams, empty: boolean) {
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

// The `/actions/...` API keeps a small list that row actions and the editor change, for
// the action and editor tests (upgrade-studio-post-list design.md §10). POST /__reset
// restores it. A post's failure mode, set with POST /__fail?id=…&mode=500|401|404|hang|bad-body, applies
// to its next row actions; `&route=get|change|tags|create` sets it for reading, changing,
// tagging or (with `id=new`) creating instead. `bad-body` publishes but answers 200 with `{}`.
// `&once=1` makes it apply to the next such request only.
// POST /__add-zebra adds the published post Zebra, for tests that need a fourth post.
type StoredPost = StudioPostSummary & { body: string };
const bodies: Record<string, string> = {
  [posts.plans.id]: 'Ideas for 2027',
  [posts.hello.id]: 'Hello, world.',
  [posts.untitledDraft.id]: 'Went to the sea.',
};
const initial = (): StoredPost[] =>
  [{ ...posts.plans, title: 'Plans' }, { ...posts.hello }, { ...posts.untitledDraft }].map((post) => ({
    ...post,
    tags: [...post.tags],
    body: bodies[post.id] ?? '',
  }));
let store = initial();
/** A tag that exists under another slug: a name with the slug `foo` clashes with "Foo" (`foo-old`). */
const clashingSlug = 'foo';
let created = 0;
const failures = new Map<string, string>();
/** The failure modes that apply to one request only. */
const onceOnly = new Set<string>();

// POST /__hold keeps every action request back, before it reads or changes the list, until
// POST /__release handles them one at a time in arrival order (speed-up-test-runs design.md §3).
// POST /__reset closes held requests unhandled, so none can change the restored list.
let holding = false;
const held: { res: ServerResponse; handle: () => void }[] = [];

/** Handles every held request, one at a time, each to its end, in arrival order. */
function release() {
  holding = false;
  for (let next = held.shift(); next !== undefined; next = held.shift()) next.handle();
}

/** Closes every held request without handling it. */
function dropHeld() {
  holding = false;
  for (const { res } of held.splice(0)) res.destroy();
}

function actionCounts() {
  return {
    draft: store.filter((post) => post.status === 'draft').length,
    published: store.filter((post) => post.status === 'published').length,
  };
}

function summary({ body: _body, ...post }: StoredPost): StudioPostSummary {
  return post;
}

/** The mode set for this route and post, if any. */
function failure(route: string, id: string): string | undefined {
  const key = `${route}:${id}`;
  const mode = failures.get(key);
  if (onceOnly.delete(key)) failures.delete(key);
  return mode;
}

/** Answers a failure mode: true when it did. */
function failed(res: ServerResponse, mode: string | undefined): boolean {
  if (mode === 'hang') return true;
  if (mode === '500') {
    problem(res, 500, 'Internal Server Error');
    return true;
  }
  // As if the session ended just before this request (add-owner-login tasks 3.12).
  if (mode === '401') {
    problem(res, 401, 'Unauthorized');
    return true;
  }
  return false;
}

/** A slug as the API makes one: the title's or the date's, with the lowest free number. */
function freeSlug(title: string | null): string {
  const base = slugify(title ?? '') || dateSlug(new Date());
  const taken = new Set(store.map((post) => post.slug));
  if (!taken.has(base)) return base;
  let number = 2;
  while (taken.has(`${base}-${String(number)}`)) number++;
  return `${base}-${String(number)}`;
}

function createPost(res: ServerResponse, body: unknown) {
  if (failed(res, failure('create', 'new'))) return;
  const input = body as { title?: string | null; slug?: string; body?: string };
  if (typeof input.body !== 'string') return problem(res, 400, 'Bad Request');
  if (input.slug !== undefined && store.some((post) => post.slug === input.slug)) return problem(res, 409, 'Conflict');
  created++;
  const at = new Date().toISOString();
  const post: StoredPost = {
    id: `00000000-0000-4000-8000-${String(100 + created).padStart(12, '0')}`,
    title: input.title ?? null,
    slug: input.slug ?? freeSlug(input.title ?? null),
    status: 'draft',
    publishedAt: null,
    tags: [],
    createdAt: at,
    updatedAt: at,
    body: input.body,
  };
  store.push(post);
  json(res, 201, post);
}

function changePost(res: ServerResponse, post: StoredPost, body: unknown) {
  const changes = body as { title?: string | null; slug?: string; body?: string };
  if (changes.slug !== undefined && changes.slug !== post.slug) {
    if (post.status === 'published' || store.some((other) => other.slug === changes.slug)) return problem(res, 409, 'Conflict');
  }
  Object.assign(post, changes, { updatedAt: new Date().toISOString() });
  json(res, 200, post satisfies Post);
}

function setTags(res: ServerResponse, post: StoredPost, body: unknown) {
  const names = (body as { tags?: unknown }).tags;
  if (!Array.isArray(names)) return problem(res, 400, 'Bad Request');
  const tags = new Map<string, string>();
  for (const raw of names) {
    const name = normalizeTagName(String(raw));
    const slug = slugify(name);
    if (slug === clashingSlug) return problem(res, 409, 'Conflict');
    if (!tags.has(slug)) tags.set(slug, name);
  }
  post.tags = [...tags].map(([slug, name]) => ({ slug, name }));
  post.updatedAt = new Date().toISOString();
  json(res, 200, post satisfies Post);
}

/** The editor's routes: read, change and tag one post. */
function editorRoute(res: ServerResponse, method: string, id: string, tags: boolean, body: unknown) {
  let route = method === 'GET' ? 'get' : 'change';
  if (tags) route = 'tags';
  const mode = failure(route, id);
  if (failed(res, mode)) return;
  // '404': the post was deleted elsewhere, just before this request.
  if (mode === '404') store = store.filter((candidate) => candidate.id !== id);
  const post = store.find((candidate) => candidate.id === id);
  if (post === undefined) return problem(res, 404, 'Not Found');
  if (tags && method === 'PUT') return setTags(res, post, body);
  if (method === 'GET') return json(res, 200, post);
  return changePost(res, post, body);
}

function action(res: ServerResponse, method: string, path: string, body: unknown) {
  if (method === 'POST' && path === '/studio/posts') return createPost(res, body);
  const editor = /^\/studio\/posts\/([^/]+)(\/tags)?$/.exec(path);
  if (editor !== null && (method === 'GET' || method === 'PATCH' || editor[2] !== undefined)) {
    return editorRoute(res, method, editor[1] ?? '', editor[2] !== undefined, body);
  }
  const match = /^\/studio\/posts\/([^/]+)(\/publication)?$/.exec(path);
  if (match === null) return problem(res, 404, 'Not Found');
  const [, id, publication] = match;
  const mode = failure('post', id ?? '');
  if (mode === 'hang') return; // Never answers; the studio's timeout gives up.
  if (failed(res, mode === '500' || mode === '401' ? mode : undefined)) return;
  // '404': the post was deleted elsewhere, just before this action.
  if (mode === '404') store = store.filter((candidate) => candidate.id !== id);
  const post = store.find((candidate) => candidate.id === id);
  if (post === undefined) return problem(res, 404, 'Not Found');
  if (publication !== undefined) return changePublication(res, post, method, mode);
  if (method !== 'DELETE') return problem(res, 405, 'Method Not Allowed');
  store = store.filter((candidate) => candidate !== post);
  res.writeHead(204).end();
}

/** Publish (PUT) or unpublish (DELETE), as the API: a first publication date is kept, and both set the update time. */
function changePublication(res: ServerResponse, post: StoredPost, method: string, mode: string | undefined) {
  const at = new Date().toISOString();
  if (method === 'PUT') {
    post.status = 'published';
    post.publishedAt ??= at;
    post.updatedAt = at;
    return json(res, 200, mode === 'bad-body' ? {} : post);
  }
  if (method !== 'DELETE') return problem(res, 405, 'Method Not Allowed');
  Object.assign(post, { status: 'draft', updatedAt: at });
  res.writeHead(204).end();
}

/** The test-control routes (POST /__…): each sets the actions API's state and answers 200 at once, never held. */
const controls: Record<string, (url: URL) => void> = {
  '/__hold': () => {
    holding = true;
  },
  '/__release': release,
  '/__end-session': () => {
    sessionEnded = true;
    renewedToken = null;
  },
  '/__sign-in': (url) => {
    signInMode = url.searchParams.get('mode') ?? 'ok';
  },
  '/__sign-in-release': releaseSignIns,
  '/__sessions': (url) => {
    sessionsMode = url.searchParams.get('mode') ?? 'ok';
  },
  '/__sessions-release': releaseSessions,
  '/__sign-out': (url) => {
    signOutMode = url.searchParams.get('mode') ?? 'ok';
  },
  '/__sign-out-release': releaseSignOuts,
  '/__reset': () => {
    sessionEnded = false;
    renewedToken = null;
    signInMode = 'ok';
    releaseSignIns();
    sessionsMode = 'ok';
    releaseSessions();
    signOutMode = 'ok';
    releaseSignOuts();
    signOuts = [];
    usedTokens.clear();
    usedTokens.add('u'.repeat(43)).add('e'.repeat(43));
    dropHeld();
    store = initial();
    failures.clear();
    onceOnly.clear();
    created = 0;
  },
  '/__fail': (url) => {
    const route = url.searchParams.get('route') ?? 'post';
    const key = `${route}:${url.searchParams.get('id') ?? ''}`;
    failures.set(key, url.searchParams.get('mode') ?? '500');
    if (url.searchParams.get('once') === '1') onceOnly.add(key);
    else onceOnly.delete(key);
  },
  // A post deleted elsewhere, at once, even while the studio's own actions are held.
  '/__delete': (url) => {
    store = store.filter((post) => post.id !== url.searchParams.get('id'));
  },
  '/__add-zebra': () => {
    if (!store.some((post) => post.id === posts.zebra.id)) store.push({ ...posts.zebra, body: '' });
  },
};

function actionsApi(res: ServerResponse, method: string, url: URL, path: string, body: unknown) {
  const control = method === 'POST' && Object.hasOwn(controls, path) ? controls[path] : undefined;
  if (control !== undefined) {
    control(url);
    return json(res, 200, {});
  }
  if (method === 'GET' && path === '/studio/posts') {
    const status = url.searchParams.get('status');
    const items = store.filter((post) => status === null || post.status === status).map(summary);
    return json(res, 200, { items, nextCursor: null });
  }
  if (method === 'GET' && path === '/studio/posts/counts') return json(res, 200, actionCounts());
  // GET /actions/__post?id=…: the stored post for a test to inspect, whatever failure modes are set.
  if (method === 'GET' && path === '/__post') {
    const stored = store.find((candidate) => candidate.id === url.searchParams.get('id'));
    return stored === undefined ? problem(res, 404, 'Not Found') : json(res, 200, stored);
  }
  if (holding) {
    held.push({ res, handle: () => action(res, method, path, body) });
    return;
  }
  action(res, method, path, body);
}

/** The request's JSON body, or undefined when it has none or it isn't JSON. */
async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  if (text === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

// How POST /auth/sign-in-links answers (add-owner-login tasks 3.6): POST /actions/__sign-in?mode=
// 429|503|hold sets it; `hold` keeps the answers (202s) back until POST /actions/__sign-in-release.
// POST /actions/__reset answers any held one and sets it back.
let signInMode = 'ok';
const heldSignIns: (() => void)[] = [];

function releaseSignIns() {
  for (let next = heldSignIns.shift(); next !== undefined; next = heldSignIns.shift()) next();
}

/**
 * POST /auth/sign-in-links (add-owner-login tasks 3.3): 202 for any address, except
 * `owner@localhost`, which the API's own rule refuses with a 400 naming `email`.
 */
function signInLink(res: ServerResponse, body: unknown) {
  if (signInMode === '429') {
    res.setHeader('retry-after', '540');
    return problem(res, 429, 'Too Many Requests');
  }
  if (signInMode === '503') return problem(res, 503, 'Service Unavailable');
  if (signInMode === 'hold') {
    heldSignIns.push(() => res.writeHead(202).end());
    return;
  }
  const email = (body as { email?: unknown } | undefined)?.email;
  if (email !== 'owner@localhost') {
    res.writeHead(202).end();
    return;
  }
  json(
    res,
    400,
    { type: 'about:blank', title: 'Bad Request', status: 400, detail: secretDetail, errors: [{ field: 'email', message: secretDetail }] },
    'application/problem+json',
  );
}

// POST /auth/sessions (add-owner-login tasks 3.7): a token of the API's shape is accepted once,
// answering the test session; `u` or `e` 43 times (used, expired) and anything else get the 400.
// POST /actions/__sessions?mode=503|hold|ok sets how it answers; `hold` keeps answers back until
// POST /actions/__sessions-release. POST /actions/__reset forgets used tokens and answers any held one.
let sessionsMode = 'ok';
const heldSessions: (() => void)[] = [];
const usedTokens = new Set(['u'.repeat(43), 'e'.repeat(43)]);

function releaseSessions() {
  for (let next = heldSessions.shift(); next !== undefined; next = heldSessions.shift()) next();
}

function answerSession(res: ServerResponse, body: unknown) {
  if (sessionsMode === '503') return problem(res, 503, 'Service Unavailable');
  const token = (body as { token?: unknown } | undefined)?.token;
  const answer = () => {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || usedTokens.has(token)) return problem(res, 400, 'Bad Request');
    usedTokens.add(token);
    const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    if (sessionEnded) {
      renewals += 1;
      renewedToken = `studio-page-test-renewed-session-${String(renewals)}`;
    }
    json(res, 201, { token: renewedToken ?? testSessionToken, expiresAt });
  };
  if (sessionsMode === 'hold') heldSessions.push(answer);
  else answer();
}

// DELETE /auth/session (add-owner-login tasks 3.9): records the Authorization it got, readable at
// GET /__sign-outs, and answers 204. POST /actions/__sign-out?mode=hold keeps answers back until
// POST /actions/__sign-out-release; POST /actions/__reset answers them and clears the record.
let signOutMode = 'ok';
const heldSignOuts: (() => void)[] = [];
let signOuts: string[] = [];

function releaseSignOuts() {
  for (let next = heldSignOuts.shift(); next !== undefined; next = heldSignOuts.shift()) next();
}

function endSession(req: IncomingMessage, res: ServerResponse) {
  signOuts.push(req.headers.authorization ?? '');
  const answer = () => res.writeHead(204).end();
  if (signOutMode === 'hold') heldSignOuts.push(answer);
  else answer();
}

/** Answers what every API shares: sign-in, and the 401 on /studio/* without the session. True when it answered. */
function sharedRoute(req: IncomingMessage, res: ServerResponse, method: string, path: string, body: unknown): boolean {
  if (method === 'POST' && path === '/auth/sign-in-links') {
    signInLink(res, body);
    return true;
  }
  if (method === 'POST' && path === '/auth/sessions') {
    answerSession(res, body);
    return true;
  }
  if (method === 'DELETE' && path === '/auth/session') {
    endSession(req, res);
    return true;
  }
  if (path.startsWith('/studio/') && !signedIn(req)) {
    problem(res, 401, 'Unauthorized');
    return true;
  }
  return false;
}

/** Which of the three APIs a path is for, and the path with its prefix stripped. */
function apiOf(pathname: string): { api: 'main' | 'empty' | 'actions'; path: string } {
  for (const api of ['actions', 'empty'] as const) {
    if (pathname.startsWith(`/${api}/`)) return { api, path: pathname.slice(api.length + 1) };
  }
  return { api: 'main', path: pathname };
}

const server = createServer((req, res) => void handle(req, res));

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
  const method = req.method ?? 'GET';
  if (method === 'GET' && url.pathname === '/__requests') return json(res, 200, requests);
  if (method === 'GET' && url.pathname === '/__sign-outs') return json(res, 200, signOuts);
  if (method === 'POST' && url.pathname === '/__list-hold') {
    listHolding = true;
    return json(res, 200, {});
  }
  if (method === 'POST' && url.pathname === '/__list-release') return json(res, 200, { released: releaseLists() });
  const body = method === 'GET' ? undefined : await readBody(req);
  requests.push({ method, path: url.pathname, query: url.search, ...(body !== undefined && { body }) });

  // `/empty/...` is a second API with no posts, so one process serves both scenarios.
  const { api, path } = apiOf(url.pathname);
  if (sharedRoute(req, res, method, path, body)) return;
  if (api === 'actions') return actionsApi(res, method, url, path, body);
  const empty = api === 'empty';

  if (method !== 'GET') return problem(res, 405, 'Method Not Allowed');
  if (path === '/studio/posts') return listPosts(res, url.searchParams, empty);
  if (path === '/studio/posts/counts') return countPosts(res, url.searchParams, empty);
  problem(res, 404, 'Not Found');
}

server.listen(port, '127.0.0.1', () => {
  console.log(`fake API listening on ${port}`);
});
