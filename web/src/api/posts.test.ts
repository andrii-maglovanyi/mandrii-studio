import { describe, expect, it } from 'vitest';
import type { PostPage, PublicPost } from '@mandrii/api-client';
import { createPostsApi } from './posts';

const baseUrl = 'http://api.test';

const page: PostPage = {
  items: [
    {
      slug: 'second-post',
      title: 'Second post',
      publishedAt: '2027-01-05T09:00:00.000Z',
      tags: [{ slug: 'go', name: 'Go' }],
    },
  ],
  nextCursor: 'b2xkZXI',
};

const post: PublicPost = {
  slug: 'hello-world',
  title: 'Hello world',
  publishedAt: '2026-12-27T10:00:00.000Z',
  tags: [{ slug: 'go', name: 'Go' }],
  body: '# Hi\n\nFirst post.',
};

const secretDetail = 'fake-api-secret-detail';

function problem(status: number) {
  return Response.json(
    { type: 'about:blank', title: 'Problem', status, detail: secretDetail },
    { status, headers: { 'content-type': 'application/problem+json' } },
  );
}

interface Call {
  url: string;
  next: unknown;
  cache: RequestCache | undefined;
}

/** A fetch that records each call and answers with `respond`. */
function recordingFetch(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit & { next?: unknown }) => {
    calls.push({ url: input instanceof Request ? input.url : String(input), next: init?.next, cache: init?.cache });
    return respond();
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

function api(respond: () => Response | Promise<Response>) {
  const recorder = recordingFetch(respond);
  return { ...recorder, posts: createPostsApi({ baseUrl, fetch: recorder.fetch }) };
}

async function expectRejectionWithoutDetail(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).not.toContain(secretDetail);
}

describe('listPublishedPosts', () => {
  it('returns the page from a 200, fetched without Next\'s fetch cache', async () => {
    // postsApi() caches the result instead: Next's fetch cache never stores a 404.
    const { posts, calls } = api(() => Response.json(page));

    await expect(posts.listPublishedPosts()).resolves.toEqual(page);
    expect(calls).toEqual([{ url: 'http://api.test/posts', next: undefined, cache: 'no-store' }]);
  });

  it('sends the cursor', async () => {
    const { posts, calls } = api(() => Response.json(page));

    await posts.listPublishedPosts('b2xkZXI');

    expect(calls.map((call) => call.url)).toEqual(['http://api.test/posts?cursor=b2xkZXI']);
  });

  it('returns null (not found) when the API rejects the cursor with 400', async () => {
    const { posts } = api(() => problem(400));

    await expect(posts.listPublishedPosts('not-a-cursor')).resolves.toBeNull();
  });

  it('throws on a 400 without a cursor, since the site sent nothing the visitor chose', async () => {
    const { posts } = api(() => problem(400));

    await expectRejectionWithoutDetail(posts.listPublishedPosts());
  });

  it('throws on a 500 without the problem detail in the message', async () => {
    const { posts } = api(() => problem(500));

    await expectRejectionWithoutDetail(posts.listPublishedPosts());
  });

  it('throws on a network error', async () => {
    const { posts } = api(() => Promise.reject(new TypeError('fetch failed')));

    await expectRejectionWithoutDetail(posts.listPublishedPosts());
  });

  it('throws on a 200 whose body is not JSON', async () => {
    const { posts } = api(() => new Response('<html>proxy error</html>', { headers: { 'content-type': 'application/json' } }));

    await expectRejectionWithoutDetail(posts.listPublishedPosts());
  });
});

describe('getPublishedPost', () => {
  it('returns the post from a 200, fetched without Next\'s fetch cache', async () => {
    const { posts, calls } = api(() => Response.json(post));

    await expect(posts.getPublishedPost('hello-world')).resolves.toEqual(post);
    expect(calls).toEqual([{ url: 'http://api.test/posts/hello-world', next: undefined, cache: 'no-store' }]);
  });

  it('throws on a 400, which no slug should get', async () => {
    const { posts } = api(() => problem(400));

    await expectRejectionWithoutDetail(posts.getPublishedPost('hello-world'));
  });

  it('throws on a 200 whose body is not JSON', async () => {
    const { posts } = api(() => new Response('<html>proxy error</html>', { headers: { 'content-type': 'application/json' } }));

    await expectRejectionWithoutDetail(posts.getPublishedPost('hello-world'));
  });

  it.each([
    ['a dot', '.'],
    ['two dots', '..'],
    ['a slug longer than the API accepts', 'a'.repeat(101)],
    // Shapes the contract's slug pattern (^[a-z0-9]+(?:-[a-z0-9]+)*$) rules out.
    ['capitals', 'Hello-World'],
    ['a non-ASCII letter', 'café'],
    ['a dot inside', 'a.b'],
    ['a leading hyphen', '-hello'],
    ['a trailing hyphen', 'hello-'],
    ['a double hyphen', 'hello--world'],
    ['a space', 'hello world'],
    ['nothing', ''],
  ])('returns null for %s without calling the API', async (_name, slug) => {
    // `.` and `..` survive encodeURIComponent and fetch resolves them, so the request
    // would go to /posts/ or the API's root, which can answer 200 with something else.
    const { posts, calls } = api(() => Response.json(page));

    await expect(posts.getPublishedPost(slug)).resolves.toBeNull();
    expect(calls).toEqual([]);
  });

  it.each(['hello-world', 'a', '2026-notes', 'a'.repeat(100)])('calls the API for the valid slug %s', async (slug) => {
    const { posts, calls } = api(() => Response.json(post));

    await posts.getPublishedPost(slug);

    expect(calls).toHaveLength(1);
  });

  it.each([404, 414])('returns null (not found) on %i', async (status) => {
    const { posts } = api(() => problem(status));

    await expect(posts.getPublishedPost('nope')).resolves.toBeNull();
  });

  it('throws on a 500 without the problem detail in the message', async () => {
    const { posts } = api(() => problem(500));

    await expectRejectionWithoutDetail(posts.getPublishedPost('hello-world'));
  });

  it('throws on a network error', async () => {
    const { posts } = api(() => Promise.reject(new TypeError('fetch failed')));

    await expectRejectionWithoutDetail(posts.getPublishedPost('hello-world'));
  });
});

describe('the API address', () => {
  it('drops a trailing slash, since the client appends /posts', async () => {
    const { calls, fetch } = recordingFetch(() => Response.json(page));
    const posts = createPostsApi({ baseUrl: 'http://api.test/base//', fetch });

    await posts.listPublishedPosts();

    expect(calls.map((call) => call.url)).toEqual(['http://api.test/base/posts']);
  });
});

describe('a hung API', () => {
  /** A fetch that never answers, and rejects only when its signal aborts. */
  function hungFetch() {
    return ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
      })) as typeof globalThis.fetch;
  }

  /** How a call settles within `ms`: its error, 'resolved', or 'still waiting'. */
  function settleWithin(promise: Promise<unknown>, ms: number) {
    const waiting = new Promise<string>((resolve) => setTimeout(() => resolve('still waiting'), ms));
    return Promise.race([promise.then(() => 'resolved', (error: unknown) => error), waiting]);
  }

  it('times out and throws, for the list and for a post', async () => {
    const posts = createPostsApi({ baseUrl, fetch: hungFetch(), timeoutMs: 20 });

    const list = await settleWithin(posts.listPublishedPosts(), 1_000);
    const post = await settleWithin(posts.getPublishedPost('hello-world'), 1_000);

    expect(list).toBeInstanceOf(Error);
    expect(post).toBeInstanceOf(Error);
    expect(String(list)).not.toContain(secretDetail);
  });
});

describe('without an API address', () => {
  it('throws a message naming API_URL and calls nothing', async () => {
    const { calls, fetch } = recordingFetch(() => Response.json(page));
    const posts = createPostsApi({ baseUrl: undefined, fetch });

    await expect(posts.listPublishedPosts()).rejects.toThrow('API_URL');
    await expect(posts.getPublishedPost('hello-world')).rejects.toThrow('API_URL');
    expect(calls).toEqual([]);
  });
});
