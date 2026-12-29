import { describe, expect, it } from 'vitest';
import type { StudioPostPage } from '@mandrii/api-client';
import type { ListQuery } from '../list/query.ts';
import { createStudioApi } from './posts.ts';

const baseUrl = 'http://api.test';
const defaults: ListQuery = { sort: 'updatedAt', order: 'desc' };

const page: StudioPostPage = {
  items: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      title: 'Plans',
      slug: 'plans',
      status: 'draft',
      publishedAt: null,
      tags: [{ slug: 'go', name: 'Go' }],
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-28T14:05:00.000Z',
    },
  ],
  nextCursor: 'bmV4dA',
};

const secretDetail = 'fake-api-secret-detail';

function problem(status: number) {
  return Response.json(
    { type: 'about:blank', title: 'Problem', status, detail: secretDetail },
    { status, headers: { 'content-type': 'application/problem+json' } },
  );
}

interface Call {
  method?: string;
  url: string;
  cache: RequestCache | undefined;
  next: unknown;
}

function recordingFetch(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit & { next?: unknown }) => {
    const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
    calls.push({
      ...(method !== 'GET' && { method }),
      url: input instanceof Request ? input.url : String(input),
      cache: init?.cache,
      next: init?.next,
    });
    return respond();
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

function api(respond: () => Response | Promise<Response>) {
  const recorder = recordingFetch(respond);
  return { ...recorder, studio: createStudioApi({ baseUrl, fetch: recorder.fetch }) };
}

async function rejection(promise: Promise<unknown>): Promise<Error> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(Error);
  return error as Error;
}

describe('listPosts', () => {
  it('returns the page from a 200, fetched with no cache', async () => {
    const { studio, calls } = api(() => Response.json(page));

    await expect(studio.listPosts(defaults)).resolves.toEqual({ kind: 'page', page });
    expect(calls).toEqual([{ url: 'http://api.test/studio/posts', cache: 'no-store', next: undefined }]);
  });

  it('sends only the values that differ from the defaults, and never limit', async () => {
    const { studio, calls } = api(() => Response.json(page));

    await studio.listPosts({ status: 'draft', tag: 'go', sort: 'createdAt', order: 'asc', cursor: 'bmV4dA' });
    await studio.listPosts({ ...defaults, status: 'published' });

    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/studio/posts?status=draft&tag=go&sort=createdAt&order=asc&cursor=bmV4dA',
      'http://api.test/studio/posts?status=published',
    ]);
  });

  it('sends the search, encoded', async () => {
    const { studio, calls } = api(() => Response.json(page));

    await studio.listPosts({ ...defaults, q: 'sea walk' });

    expect(calls.map((call) => call.url)).toEqual(['http://api.test/studio/posts?q=sea%20walk']);
  });

  it('sends a cursor with reserved characters encoded', async () => {
    const { studio, calls } = api(() => Response.json(page));

    await studio.listPosts({ ...defaults, cursor: 'a+b/c=' });

    expect(calls.map((call) => call.url)).toEqual(['http://api.test/studio/posts?cursor=a%2Bb%2Fc%3D']);
  });

  it('reports a cursor the API rejects with 400', async () => {
    const { studio } = api(() => problem(400));

    await expect(studio.listPosts({ ...defaults, cursor: 'stale' })).resolves.toEqual({ kind: 'rejected-cursor' });
  });

  it.each([
    ['a 400 without a cursor', () => problem(400)],
    ['a 500', () => problem(500)],
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
    ['a 200 whose body is not JSON', () => new Response('<html>proxy error</html>', { headers: { 'content-type': 'application/json' } })],
  ])('throws on %s, without the problem detail', async (_name, respond) => {
    const { studio } = api(respond);

    const error = await rejection(studio.listPosts(defaults));
    expect(error.message).toContain('GET /studio/posts failed');
    expect(error.message).not.toContain(secretDetail);
  });

  it('keeps the network error as the cause, for the server log', async () => {
    const networkError = new TypeError('fetch failed');
    const { studio } = api(() => Promise.reject(networkError));

    const error = await rejection(studio.listPosts(defaults));
    expect(error.cause).toBe(networkError);
  });

  it('keeps the parse error as the cause of a 200 that is not JSON', async () => {
    const { studio } = api(() => new Response('<html>proxy error</html>', { headers: { 'content-type': 'application/json' } }));

    const error = await rejection(studio.listPosts(defaults));
    expect(error.cause).toBeInstanceOf(SyntaxError);
  });

  it('gives an HTTP error no cause, so the problem detail stays out of the log', async () => {
    const { studio } = api(() => problem(500));

    const error = await rejection(studio.listPosts(defaults));
    expect(error.cause).toBeUndefined();
  });

  it.each([
    ['HTML', () => new Response('<html>proxy page</html>', { headers: { 'content-type': 'text/html' } }), "isn't JSON"],
    ['no content type', () => new Response('<html>proxy page</html>'), "isn't JSON"],
    ['an empty body', () => new Response('', { headers: { 'content-type': 'application/json' } }), "isn't a page of posts"],
    ['JSON that is not a page', () => Response.json({ items: 'none', nextCursor: null }), "isn't a page of posts"],
    ['a page with a bad cursor', () => Response.json({ items: [], nextCursor: 7 }), "isn't a page of posts"],
  ])('throws on a 200 with %s, naming the problem', async (_name, respond, problemText) => {
    const { studio } = api(respond);

    const error = await rejection(studio.listPosts(defaults));
    expect(error.message).toContain(`GET /studio/posts failed: 200 with a body that ${problemText}`);
  });

  it('says so when the body stops arriving before the timeout', async () => {
    const stalled = ((_input: RequestInfo | URL, init?: RequestInit) => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"items":['));
          init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
        },
      });
      return Promise.resolve(new Response(body, { headers: { 'content-type': 'application/json' } }));
    }) as typeof globalThis.fetch;

    const error = await rejection(createStudioApi({ baseUrl, fetch: stalled, timeoutMs: 50 }).listPosts(defaults));
    expect(error.message).toBe('GET /studio/posts failed: 200, then timed out reading the body');
  });

  it('throws on a 500 with a cursor, too', async () => {
    const { studio } = api(() => problem(500));

    const error = await rejection(studio.listPosts({ ...defaults, cursor: 'c1' }));
    expect(error.message).toContain('500');
  });
});

describe('countPosts', () => {
  it('returns the counts, asking with only the tag and search, never the status or sort', async () => {
    const { studio, calls } = api(() => Response.json({ draft: 1, published: 2 }));

    await expect(
      studio.countPosts({ status: 'draft', tag: 'go', q: 'kyiv', sort: 'title', order: 'asc', cursor: 'bmV4dA' }),
    ).resolves.toEqual({ draft: 1, published: 2 });
    expect(calls).toEqual([{ url: 'http://api.test/studio/posts/counts?tag=go&q=kyiv', cache: 'no-store', next: undefined }]);
  });

  it('asks with no parameters for the default list', async () => {
    const { studio, calls } = api(() => Response.json({ draft: 0, published: 0 }));

    await studio.countPosts(defaults);

    expect(calls.map((call) => call.url)).toEqual(['http://api.test/studio/posts/counts']);
  });

  it('throws on a 500 without the problem detail', async () => {
    const { studio } = api(() => problem(500));

    const error = await rejection(studio.countPosts(defaults));

    expect(error.message).toBe('GET /studio/posts/counts failed: 500');
    expect(JSON.stringify(error)).not.toContain(secretDetail);
  });

  it.each([
    ['a body that is not JSON', () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })],
    ['JSON that is not counts', () => Response.json({ draft: 'one' })],
  ])('throws on a 200 with %s', async (_name, respond) => {
    const { studio } = api(respond);

    const error = await rejection(studio.countPosts(defaults));

    expect(error.message).toMatch(/^GET \/studio\/posts\/counts failed: 200/);
  });
});

describe('the API address', () => {
  it('throws, naming API_URL, when it is not set', async () => {
    const { fetch, calls } = recordingFetch(() => Response.json(page));

    const error = await rejection(createStudioApi({ baseUrl: undefined, fetch }).listPosts(defaults));
    expect(error.message).toContain('API_URL');
    expect(calls).toEqual([]);
  });

  it('drops a trailing slash, since the client appends /studio/posts', async () => {
    const { calls, fetch } = recordingFetch(() => Response.json(page));

    await createStudioApi({ baseUrl: 'http://api.test/base//', fetch }).listPosts(defaults);

    expect(calls.map((call) => call.url)).toEqual(['http://api.test/base/studio/posts']);
  });
});

describe('the timeout', () => {
  it('gives up on an API that never answers', async () => {
    const hung = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
      })) as typeof globalThis.fetch;

    const error = await rejection(createStudioApi({ baseUrl, fetch: hung, timeoutMs: 50 }).listPosts(defaults));
    expect(error.message).toContain('no response');
  });
});

describe('row actions', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const noContent = () => new Response(null, { status: 204 });

  it.each(['not-a-uuid', '../../studio/posts', ''])('refuses the id %j without a request', async (bad) => {
    const { studio, calls } = api(noContent);

    for (const action of [studio.publishPost, studio.unpublishPost, studio.deletePost]) {
      await expect(action(bad)).resolves.toEqual({ ok: false });
    }
    expect(calls).toEqual([]);
  });

  it('publishes with PUT on the publication, unpublishes with DELETE on it, deletes with DELETE on the post', async () => {
    const { studio, calls } = api(noContent);

    await expect(studio.publishPost(id)).resolves.toEqual({ ok: true });
    await expect(studio.unpublishPost(id)).resolves.toEqual({ ok: true });
    await expect(studio.deletePost(id)).resolves.toEqual({ ok: true });

    expect(calls.map((call) => [call.method, call.url])).toEqual([
      ['PUT', `http://api.test/studio/posts/${id}/publication`],
      ['DELETE', `http://api.test/studio/posts/${id}/publication`],
      ['DELETE', `http://api.test/studio/posts/${id}`],
    ]);
  });

  it('counts a 404 as done for unpublish and delete, and as gone for publish', async () => {
    const { studio } = api(() => problem(404));

    await expect(studio.unpublishPost(id)).resolves.toEqual({ ok: true });
    await expect(studio.deletePost(id)).resolves.toEqual({ ok: true });
    await expect(studio.publishPost(id)).resolves.toEqual({ ok: false, reason: 'gone' });
  });

  it('fails on a 500, returning nothing from the API', async () => {
    const { studio } = api(() => problem(500));

    for (const action of [studio.publishPost, studio.unpublishPost, studio.deletePost]) {
      await expect(action(id)).resolves.toEqual({ ok: false });
    }
  });

  it('fails when the API never answers', async () => {
    const hung = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
      })) as typeof globalThis.fetch;

    await expect(createStudioApi({ baseUrl, fetch: hung, timeoutMs: 50 }).deletePost(id)).resolves.toEqual({ ok: false });
  });
});
