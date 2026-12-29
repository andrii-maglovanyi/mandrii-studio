import { countStudioPosts, deletePost, listStudioPosts, publishPost, unpublishPost, type ListStudioPostsData, type StudioPostCounts, type StudioPostPage } from '@mandrii/api-client';
import { createClient, createConfig } from '@mandrii/api-client/client';
import { defaultOrder, defaultSort, type ListQuery } from '../list/query.ts';

/** How long one API call may take before it counts as failed. */
const defaultTimeoutMs = 8_000;

export interface StudioApiOptions {
  /** The API's base URL; `API_URL` on the server. */
  baseUrl: string | undefined;
  /** Replaces the global fetch (tests). */
  fetch?: typeof fetch;
  /** Replaces the 8-second timeout (tests). */
  timeoutMs?: number;
}

export type ActionResult = { ok: true } | { ok: false; reason?: 'gone' };

export type ListResult = { kind: 'page'; page: StudioPostPage } | { kind: 'rejected-cursor' };

interface Outcome {
  error?: unknown;
  response?: Response;
}

/**
 * The error for an answer the page can't use. Its message names the request and the
 * status, never the API's problem `detail`, so nothing the API wrote can reach a page.
 * A network error, a timeout or a parse error is kept as the `cause`, so the server log
 * tells them apart; an HTTP error's `error` is the problem body, so it gets no cause.
 */
function failure(request: string, { error, response }: Outcome): Error {
  if (response === undefined) {
    return new Error(`${request} failed: no response (network error or timeout)`, { cause: error });
  }
  if (!response.ok) return new Error(`${request} failed: ${response.status}`);
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return new Error(`${request} failed: ${response.status}, then timed out reading the body`, { cause: error });
  }
  return new Error(`${request} failed: ${response.status} with a body that isn't JSON`, { cause: error });
}

/**
 * Whether a 200's body has the page's outer shape. The items themselves are trusted to
 * match the contract, as in web/; this only turns an empty body or a proxy's JSON into a
 * clear error instead of a TypeError while rendering.
 */
function isPage(data: unknown): data is StudioPostPage {
  if (typeof data !== 'object' || data === null) return false;
  const { items, nextCursor } = data as Record<string, unknown>;
  return Array.isArray(items) && (nextCursor === null || typeof nextCursor === 'string');
}

/** Whether a 200's body is the counts: two whole numbers. */
function isCounts(data: unknown): data is StudioPostCounts {
  if (typeof data !== 'object' || data === null) return false;
  const { draft, published } = data as Record<string, unknown>;
  return Number.isInteger(draft) && Number.isInteger(published);
}

/** The API's post ids are UUIDs. A Server Action is a public endpoint, so anything else is refused before it reaches the API. */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs one row action: `{ ok: true }` on success, `{ ok: false }` on any failure,
 * never anything the API wrote. A 404 counts as done for unpublish and delete, and
 * as gone for publish.
 */
async function rowAction(
  id: string,
  onNotFound: 'done' | 'gone',
  call: (options: { path: { id: string } }) => Promise<{ error?: unknown; response?: Response }>,
): Promise<ActionResult> {
  if (!uuid.test(id)) return { ok: false };
  try {
    const result = await call({ path: { id } });
    if (result.error === undefined && result.response?.ok === true) return { ok: true };
    if (result.response?.status === 404) return onNotFound === 'done' ? { ok: true } : { ok: false, reason: 'gone' };
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

/**
 * The query for the API: only the values that differ from its defaults, and never
 * `limit`, so the page size is the API's 20 (design.md §3).
 */
function apiQuery(query: ListQuery): NonNullable<ListStudioPostsData['query']> {
  return {
    ...(query.status && { status: query.status }),
    ...(query.tag && { tag: query.tag }),
    ...(query.q && { q: query.q }),
    ...(query.sort !== defaultSort && { sort: query.sort }),
    ...(query.order !== defaultOrder && { order: query.order }),
    ...(query.cursor && { cursor: query.cursor }),
  };
}

/**
 * The studio's API calls. Nothing is cached: the owner must see an edit at once. A
 * network error, a timeout or an answer the page can't use throws, so Next renders the
 * error page with status 500.
 */
export function createStudioApi({ baseUrl, fetch, timeoutMs = defaultTimeoutMs }: StudioApiOptions) {
  function request() {
    if (!baseUrl) throw new Error('API_URL is not set: the studio has no API address');
    // The client appends `/studio/posts`, so a trailing slash would give `//studio/posts`.
    let base = baseUrl;
    while (base.endsWith('/')) base = base.slice(0, -1);
    const client = createClient(createConfig({ baseUrl: base, ...(fetch && { fetch }) }));
    return { client, cache: 'no-store' as const, signal: AbortSignal.timeout(timeoutMs) };
  }

  return {
    /** Publish a post. A 404 means it is gone: the list should be read again. */
    publishPost: (id: string) =>
      rowAction(id, 'gone', (options) => publishPost({ ...request(), ...options })),
    /** Turn a post back into a draft. A 404 means it's not there, which is what was asked. */
    unpublishPost: (id: string) =>
      rowAction(id, 'done', (options) => unpublishPost({ ...request(), ...options })),
    /** Delete a post. A 404 means it's already gone, which is what was asked. */
    deletePost: (id: string) =>
      rowAction(id, 'done', (options) => deletePost({ ...request(), ...options })),

    /**
     * How many posts each status has for the list's tag and search, but not its
     * status: the counts say what each status link would show.
     */
    async countPosts(query: ListQuery): Promise<StudioPostCounts> {
      const counts = { ...(query.tag && { tag: query.tag }), ...(query.q && { q: query.q }) };
      const result = await countStudioPosts({ ...request(), parseAs: 'json', query: counts });
      if (result.error !== undefined) throw failure('GET /studio/posts/counts', result);
      if (isCounts(result.data)) return result.data;
      throw new Error(`GET /studio/posts/counts failed: 200 with a body that isn't counts`);
    },

    async listPosts(query: ListQuery): Promise<ListResult> {
      // JSON whatever the Content-Type says: an HTML page from a proxy is then an error.
      const result = await listStudioPosts({ ...request(), parseAs: 'json', query: apiQuery(query) });
      if (result.error === undefined) {
        if (isPage(result.data)) return { kind: 'page', page: result.data };
        throw new Error(`GET /studio/posts failed: 200 with a body that isn't a page of posts`);
      }
      // A cursor from another query, or one mangled in the address: the API answers 400.
      // Without a cursor, a 400 means the studio sent something the contract forbids.
      if (query.cursor !== undefined && result.response?.status === 400) return { kind: 'rejected-cursor' };
      throw failure('GET /studio/posts', result);
    },
  };
}

/** The calls the pages use, with the server's `API_URL`, read when a request runs. */
export function studioApi() {
  return createStudioApi({ baseUrl: process.env.API_URL });
}
