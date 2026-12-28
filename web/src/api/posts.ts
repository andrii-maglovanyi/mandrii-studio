import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import { getPost, listPosts, type PostPage, type PublicPost } from '@mandrii/api-client';
import { createClient, createConfig } from '@mandrii/api-client/client';

/** How long a result is served from the cache before it is refreshed in the background. */
const revalidateSeconds = 60;

/** How long one API call may take before it counts as failed. */
const defaultTimeoutMs = 8_000;

/** The longest path parameter the API accepts before answering 414. */
const maxSlugLength = 100;

export interface PostsApiOptions {
  /** The API's base URL; `API_URL` on the server. */
  baseUrl: string | undefined;
  /** Replaces the global fetch (tests). */
  fetch?: typeof fetch;
  /** Replaces the 8-second timeout (tests). */
  timeoutMs?: number;
}

/**
 * Whether any post could have this slug: the contract's pattern
 * `^[a-z0-9]+(?:-[a-z0-9]+)*$` (lower-case letters, digits, single inner hyphens), at most
 * 100 characters (past that the API answers 414). Written without the nested regex. This
 * also rules out `.` and `..`, which pass through encodeURIComponent and which fetch would
 * resolve to /posts/ or the API's root.
 */
function isPossibleSlug(slug: string) {
  if (slug === '' || slug.length > maxSlugLength) return false;
  if (!/^[a-z0-9-]+$/.test(slug)) return false;
  return !slug.startsWith('-') && !slug.endsWith('-') && !slug.includes('--');
}

interface Outcome {
  error?: unknown;
  response?: Response;
}

/**
 * The error for an answer the page can't show. Its message names the request and the
 * status, never the API's problem `detail`, so nothing the API wrote can reach a page.
 */
function failure(request: string, { response }: Outcome): Error {
  if (response === undefined) return new Error(`${request} failed: no response (network error or timeout)`);
  if (response.ok) return new Error(`${request} failed: ${response.status} with a body that isn't JSON`);
  return new Error(`${request} failed: ${response.status}`);
}

/**
 * The two API calls the public pages make, uncached. `null` means "not found": the page
 * shows its 404. Anything else the API answers, a network error or a timeout throws, so
 * Next renders the error page with status 500.
 */
export function createPostsApi({ baseUrl, fetch, timeoutMs = defaultTimeoutMs }: PostsApiOptions) {
  function request() {
    if (!baseUrl) throw new Error('API_URL is not set: the site has no API address');
    // The client appends `/posts`, so a trailing slash would give `//posts`.
    let base = baseUrl;
    while (base.endsWith('/')) base = base.slice(0, -1);
    const client = createClient(createConfig({ baseUrl: base, ...(fetch && { fetch }) }));
    // Not Next's fetch cache: it stores only 200s, so a post unpublished later would stay
    // cached for good. postsApi() caches the result instead.
    return { client, cache: 'no-store' as const, signal: AbortSignal.timeout(timeoutMs) };
  }

  return {
    async listPublishedPosts(cursor?: string): Promise<PostPage | null> {
      const result = await listPosts({ ...request(), ...(cursor !== undefined && { query: { cursor } }) });
      if (result.error === undefined) return result.data;
      // A cursor is the only thing a visitor controls here; the API rejects a bad one with 400.
      if (cursor !== undefined && result.response?.status === 400) return null;
      throw failure('GET /posts', result);
    },

    async getPublishedPost(slug: string): Promise<PublicPost | null> {
      if (!isPossibleSlug(slug)) return null;
      const result = await getPost({ ...request(), path: { slug } });
      if (result.error === undefined) return result.data;
      // 404: unknown, draft or malformed slug. 414: a slug longer than the API accepts.
      const status = result.response?.status;
      if (status === 404 || status === 414) return null;
      throw failure('GET /posts/{slug}', result);
    },
  };
}

// The results, `null` included, are cached for 60 seconds, then refreshed in the
// background on the next request. A refresh that throws (5xx, timeout, network error)
// leaves the previous result in place. The API address is part of the cache key, as the
// URL was in Next's fetch cache: another API means other data. `cache()` makes the page
// and generateMetadata share one call within a request.
const listPublishedPosts = cache((baseUrl: string | undefined, cursor: string | undefined) =>
  unstable_cache(() => createPostsApi({ baseUrl }).listPublishedPosts(cursor), ['posts-list', baseUrl ?? '', cursor ?? ''], {
    revalidate: revalidateSeconds,
    tags: ['posts'],
  })(),
);

const getPublishedPost = cache((baseUrl: string | undefined, slug: string) =>
  // A slug no post can have (see isPossibleSlug) is answered before the cache, so such
  // addresses add no entries (nothing evicts them) and no over-long tags. A well-formed
  // slug the API doesn't know still caches one "not found" entry.
  isPossibleSlug(slug)
    ? unstable_cache(() => createPostsApi({ baseUrl }).getPublishedPost(slug), ['post', baseUrl ?? '', slug], {
        revalidate: revalidateSeconds,
        tags: ['posts', `post:${slug}`],
      })()
    : Promise.resolve(null),
);

/**
 * The cached calls the pages use, with the server's `API_URL`, read when a request runs,
 * never at build time.
 */
export function postsApi() {
  const baseUrl = process.env.API_URL;
  return {
    listPublishedPosts: (cursor?: string) => listPublishedPosts(baseUrl, cursor),
    getPublishedPost: (slug: string) => getPublishedPost(baseUrl, slug),
  };
}
