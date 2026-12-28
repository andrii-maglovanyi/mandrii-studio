import { getPost, listPosts, type PostPage, type PublicPost } from './gen';
import { createClient, createConfig } from './gen/client';

/** How long Next's data cache keeps an API response before refreshing it in the background. */
const revalidateSeconds = 60;

/** The longest path parameter the API accepts before answering 414. */
const maxSlugLength = 100;

export interface PostsApiOptions {
  /** The API's base URL; `API_URL` on the server. */
  baseUrl: string | undefined;
  /** Replaces the global fetch (tests). */
  fetch?: typeof fetch;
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
  if (response === undefined) return new Error(`${request} failed: no response (network error)`);
  if (response.ok) return new Error(`${request} failed: ${response.status} with a body that isn't JSON`);
  return new Error(`${request} failed: ${response.status}`);
}

/**
 * The two API calls the public pages make. `null` means "not found": the page shows
 * its 404. Anything else the API answers, or a network error, throws, so Next renders
 * the error page with status 500.
 */
export function createPostsApi({ baseUrl, fetch }: PostsApiOptions) {
  function client() {
    if (!baseUrl) throw new Error('API_URL is not set: the site has no API address');
    return createClient(createConfig({ baseUrl, ...(fetch && { fetch }) }));
  }

  return {
    async listPublishedPosts(cursor?: string): Promise<PostPage | null> {
      const result = await listPosts({
        client: client(),
        ...(cursor !== undefined && { query: { cursor } }),
        next: { revalidate: revalidateSeconds, tags: ['posts'] },
      });
      if (result.error === undefined) return result.data;
      // A cursor is the only thing a visitor controls here; the API rejects a bad one with 400.
      if (cursor !== undefined && result.response?.status === 400) return null;
      throw failure('GET /posts', result);
    },

    async getPublishedPost(slug: string): Promise<PublicPost | null> {
      // `.` and `..` pass through encodeURIComponent and fetch resolves them, which would
      // send the request to /posts/ or the API's root. No post can have either slug.
      if (slug === '.' || slug === '..') return null;
      // The API answers 414 past 100 characters (public-posts spec); skip the call, and the
      // over-long cache tag Next would warn about.
      if (slug.length > maxSlugLength) return null;
      const result = await getPost({
        client: client(),
        path: { slug },
        next: { revalidate: revalidateSeconds, tags: [`post:${slug}`] },
      });
      if (result.error === undefined) return result.data;
      // 404: unknown, draft or malformed slug. 414: a slug longer than the API accepts.
      const status = result.response?.status;
      if (status === 404 || status === 414) return null;
      throw failure('GET /posts/{slug}', result);
    },
  };
}

/** The calls with the server's `API_URL`, read when a request runs, never at build time. */
export function postsApi() {
  return createPostsApi({ baseUrl: process.env.API_URL });
}
