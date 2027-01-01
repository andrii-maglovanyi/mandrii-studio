import { countStudioPosts, createPost, deletePost, getStudioPost, listStudioPosts, publishPost, setPostTags, unpublishPost, updatePost, type ListStudioPostsData, type Post, type PostChanges, type StudioPostCounts, type StudioPostPage } from '@mandrii/api-client';
import { createClient, createConfig } from '@mandrii/api-client/client';
import { cookies } from 'next/headers';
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
  /** The owner's session token, from the `__Host-session` cookie. */
  token?: string;
}

/**
 * A page load the API answered with 401: the session has ended or there is none. The
 * page redirects to sign-in (add-owner-login design.md §7). The message names only the request.
 */
export class SignedOutError extends Error {
  constructor(request: string) {
    super(`${request} failed: 401, signed out`);
    this.name = 'SignedOutError';
  }
}

export type ActionResult = { ok: true } | { ok: false; reason?: 'gone' | 'signed-out' };

/** A publication change from the editor: the post as the API has it now, or null when it couldn't be read. */
export type EditorPublication = { ok: true; post: Post | null } | { ok: false; reason?: 'gone' | 'signed-out' };

/** The editor's fields the API can reject; a 400 names them, never with the API's words. */
export type FieldKey = 'title' | 'slug' | 'body' | 'tags';

/** A save's outcome (add-studio-post-editor design.md §4): the saved post, or why not. */
export type SaveResult =
  | { ok: true; post: Post }
  | { ok: false; reason: 'invalid'; fields: FieldKey[] }
  | { ok: false; reason: 'slug-taken' | 'tag-name-taken' | 'gone' | 'signed-out' | 'failed' };

export type PostResult = { kind: 'post'; post: Post } | { kind: 'not-found' };

/** What a create sends: no slug unless the owner wrote one, no title when it is null. */
export interface CreateInput {
  title: string | null;
  body: string;
  slug?: string;
}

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
  if (response.status === 401) return new SignedOutError(request);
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

/** A save that never reached the API. */
function failed(): Promise<SaveResult> {
  return Promise.resolve({ ok: false, reason: 'failed' });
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
    if (result.response?.status === 401) return { ok: false, reason: 'signed-out' };
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

/** Whether a 200's body is a post, as far as the editor relies on it. */
function isPost(data: unknown): data is Post {
  if (typeof data !== 'object' || data === null) return false;
  const { id, slug, body, tags } = data as Record<string, unknown>;
  return typeof id === 'string' && typeof slug === 'string' && typeof body === 'string' && Array.isArray(tags);
}

/**
 * The editor's fields a 400 names, in the editor's terms: `tags.N` and `tags` are the tag
 * field. Only the field names are read: the API's messages never reach a page.
 */
function invalidFields(error: unknown): FieldKey[] {
  const errors = (error as { errors?: unknown } | undefined)?.errors;
  if (!Array.isArray(errors)) return [];
  const keys = new Set<FieldKey>();
  for (const entry of errors) {
    const field = (entry as { field?: unknown } | null)?.field;
    if (typeof field !== 'string') continue;
    if (field === 'title' || field === 'slug' || field === 'body') keys.add(field);
    else if (field === 'tags' || field.startsWith('tags.')) keys.add('tags');
  }
  return [...keys];
}

/**
 * Runs one save request. A 409 means something different on each route, so the caller
 * names it: a taken slug for a post, a tag name taken for its tags (design.md §4), and for
 * a create without a slug no free slug found, which is a plain failure. A 400 that names
 * no field the editor has can't be shown on a field, so it is a plain failure too.
 */
async function save(
  conflict: 'slug-taken' | 'tag-name-taken' | 'failed',
  call: () => Promise<{ data?: unknown; error?: unknown; response?: Response }>,
): Promise<SaveResult> {
  try {
    const { data, error, response } = await call();
    if (error === undefined && response?.ok === true && isPost(data)) return { ok: true, post: data };
    if (response?.status === 400) {
      const fields = invalidFields(error);
      return fields.length > 0 ? { ok: false, reason: 'invalid', fields } : { ok: false, reason: 'failed' };
    }
    if (response?.status === 409) return { ok: false, reason: conflict };
    if (response?.status === 404) return { ok: false, reason: 'gone' };
    if (response?.status === 401) return { ok: false, reason: 'signed-out' };
    return { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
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
export function createStudioApi({ baseUrl, fetch, timeoutMs = defaultTimeoutMs, token }: StudioApiOptions) {
  function request() {
    if (!baseUrl) throw new Error('API_URL is not set: the studio has no API address');
    // The client appends `/studio/posts`, so a trailing slash would give `//studio/posts`.
    let base = baseUrl;
    while (base.endsWith('/')) base = base.slice(0, -1);
    const client = createClient(
      createConfig({ baseUrl: base, ...(fetch && { fetch }), ...(token !== undefined && { headers: { Authorization: `Bearer ${token}` } }) }),
    );
    return { client, cache: 'no-store' as const, signal: AbortSignal.timeout(timeoutMs) };
  }

  return {
    /** One post for the editor. A malformed id is not found without asking the API. */
    async getPost(id: string): Promise<PostResult> {
      if (!uuid.test(id)) return { kind: 'not-found' };
      const result = await getStudioPost({ ...request(), parseAs: 'json', path: { id } });
      if (result.error === undefined) {
        if (isPost(result.data)) return { kind: 'post', post: result.data };
        throw new Error(`GET /studio/posts/{id} failed: 200 with a body that isn't a post`);
      }
      if (result.response?.status === 404) return { kind: 'not-found' };
      throw failure('GET /studio/posts/{id}', result);
    },

    /** A new draft. The title is left out when null and the slug when the owner wrote none. */
    createPost: ({ title, body, slug }: CreateInput) =>
      save(slug === undefined ? 'failed' : 'slug-taken', () =>
        createPost({ ...request(), parseAs: 'json', body: { ...(title !== null && { title }), body, ...(slug !== undefined && { slug }) } }),
      ),

    /** Changes exactly the fields given. */
    updatePost: (id: string, changes: PostChanges) =>
      uuid.test(id) ? save('slug-taken', () => updatePost({ ...request(), parseAs: 'json', path: { id }, body: changes })) : failed(),

    /** Replaces the post's tags with this list. */
    setPostTags: (id: string, tags: string[]) =>
      uuid.test(id) ? save('tag-name-taken', () => setPostTags({ ...request(), parseAs: 'json', path: { id }, body: { tags } })) : failed(),

    /** Publish a post. A 404 means it is gone: the list should be read again. */
    publishPost: (id: string) =>
      rowAction(id, 'gone', (options) => publishPost({ ...request(), ...options })),
    /** Publish from the editor: the API's post comes back (improve-studio-editor-usability design.md §8). */
    async publishPostForEditor(id: string): Promise<EditorPublication> {
      if (!uuid.test(id)) return { ok: false };
      try {
        const result = await publishPost({ ...request(), parseAs: 'json', path: { id } });
        if (result.response?.ok === true) return { ok: true, post: result.error === undefined && isPost(result.data) ? result.data : null };
        if (result.response?.status === 404) return { ok: false, reason: 'gone' };
        return result.response?.status === 401 ? { ok: false, reason: 'signed-out' } : { ok: false };
      } catch {
        return { ok: false };
      }
    },
    /**
     * Turn a post back into a draft. For the list a 404 means it's not there, which is what
     * was asked; the editor passes 'gone', since it shows the post as still there.
     */
    unpublishPost: (id: string, onNotFound: 'done' | 'gone' = 'done') =>
      rowAction(id, onNotFound, (options) => unpublishPost({ ...request(), ...options })),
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

/** The cookie that holds the owner's session token (design.md §7). */
export const sessionCookie = '__Host-session';

/**
 * The calls the pages use, with the server's `API_URL`, read when a request runs, and the
 * session token from the request's cookie, sent as `Authorization: Bearer`.
 */
export async function studioApi() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (token === undefined) {
    // No session: answer every call as the API would, with 401, and send nothing (design.md §7).
    return createStudioApi({ baseUrl: process.env.API_URL, fetch: () => Promise.resolve(new Response(null, { status: 401 })) });
  }
  return createStudioApi({ baseUrl: process.env.API_URL, token });
}
