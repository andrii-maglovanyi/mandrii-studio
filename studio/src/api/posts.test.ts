import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Post, StudioPostPage } from '@mandrii/api-client';
import type { ListQuery } from '../list/query.ts';
import { createStudioApi, SignedOutError, studioApi } from './posts.ts';

// studioApi() reads the request's cookie (add-owner-login design.md §7).
const cookieJar = vi.hoisted(() => ({ session: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: (name: string) => (name === '__Host-session' && cookieJar.session !== undefined ? { value: cookieJar.session } : undefined) }),
}));

const baseUrl = 'http://api.test';
const defaults: ListQuery = { sort: 'date', order: 'desc' };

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

    await studio.listPosts({ status: 'draft', tag: 'go', sort: 'title', order: 'asc', cursor: 'bmV4dA' });
    await studio.listPosts({ ...defaults, status: 'published' });

    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/studio/posts?status=draft&tag=go&sort=title&order=asc&cursor=bmV4dA',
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

describe('the editor’s calls (add-studio-post-editor design.md §4)', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const post: Post = {
    id,
    title: 'Plans',
    slug: 'plans',
    status: 'draft',
    publishedAt: null,
    tags: [{ slug: 'go', name: 'Go' }],
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-28T14:05:00.000Z',
    body: 'Ideas for 2027',
  };
  const ok = (status = 200) => Response.json(post, { status });
  const invalid = (fields: string[]) =>
    Response.json(
      { type: 'about:blank', title: 'Bad Request', status: 400, detail: secretDetail, errors: fields.map((field) => ({ field, message: secretDetail })) },
      { status: 400, headers: { 'content-type': 'application/problem+json' } },
    );

  /** Records each request's method, URL and JSON body. */
  function bodies(respond: () => Response) {
    const sent: { method: string; url: string; body: unknown }[] = [];
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const text = await request.text();
      sent.push({ method: request.method, url: request.url, body: text === '' ? undefined : (JSON.parse(text) as unknown) });
      return respond();
    }) as typeof globalThis.fetch;
    return { sent, studio: createStudioApi({ baseUrl, fetch }) };
  }

  describe('getPost', () => {
    it('returns the post, fetched with no cache', async () => {
      const { studio, calls } = api(() => ok());

      await expect(studio.getPost(id)).resolves.toEqual({ kind: 'post', post });
      expect(calls).toEqual([{ url: `http://api.test/studio/posts/${id}`, cache: 'no-store', next: undefined }]);
    });

    it('says not found for a 404', async () => {
      const { studio } = api(() => problem(404));

      await expect(studio.getPost(id)).resolves.toEqual({ kind: 'not-found' });
    });

    it.each(['not-a-uuid', '../counts', ''])('says not found for the id %j without a request', async (bad) => {
      const { studio, calls } = api(() => ok());

      await expect(studio.getPost(bad)).resolves.toEqual({ kind: 'not-found' });
      expect(calls).toEqual([]);
    });

    it('throws on a 500, naming only the status', async () => {
      const error = await rejection(api(() => problem(500)).studio.getPost(id));

      expect(error.message).toBe(`GET /studio/posts/{id} failed: 500`);
      expect(error.message).not.toContain(secretDetail);
    });

    it('throws when the API never answers', async () => {
      const hung = ((_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
        })) as typeof globalThis.fetch;

      const error = await rejection(createStudioApi({ baseUrl, fetch: hung, timeoutMs: 50 }).getPost(id));
      expect(error.message).toContain('no response');
    });
  });

  describe('createPost', () => {
    it('sends the body and title, no slug when none is given, and returns the post', async () => {
      const { studio, sent } = bodies(() => ok(201));

      await expect(studio.createPost({ title: 'Plans', body: 'Ideas for 2027' })).resolves.toEqual({ ok: true, post });
      expect(sent).toEqual([{ method: 'POST', url: 'http://api.test/studio/posts', body: { title: 'Plans', body: 'Ideas for 2027' } }]);
    });

    it('leaves the title out when it is null, and sends a slug when one is given', async () => {
      const { studio, sent } = bodies(() => ok(201));

      await studio.createPost({ title: null, body: 'Cold.', slug: 'sea' });
      expect(sent[0]?.body).toEqual({ body: 'Cold.', slug: 'sea' });
    });

    it('reports a taken slug as slug-taken', async () => {
      await expect(api(() => problem(409)).studio.createPost({ title: null, body: '', slug: 'hello' })).resolves.toEqual({ ok: false, reason: 'slug-taken' });
    });

    // Code review: without a sent slug, a 409 means the API found no free slug: a plain failure.
    it('reports a 409 without a sent slug as a failed save, not a taken slug', async () => {
      await expect(api(() => problem(409)).studio.createPost({ title: 'Hello', body: '' })).resolves.toEqual({ ok: false, reason: 'failed' });
    });
  });

  describe('updatePost', () => {
    it('sends exactly the changes with PATCH, null title included', async () => {
      const { studio, sent } = bodies(() => ok());

      await expect(studio.updatePost(id, { title: null })).resolves.toEqual({ ok: true, post });
      expect(sent).toEqual([{ method: 'PATCH', url: `http://api.test/studio/posts/${id}`, body: { title: null } }]);
    });

    it('maps each invalid field of a 400 to its key, with nothing the API wrote', async () => {
      const result = await api(() => invalid(['title', 'slug', 'body', 'surprise'])).studio.updatePost(id, { body: 'x' });

      expect(result).toEqual({ ok: false, reason: 'invalid', fields: ['title', 'slug', 'body'] });
      expect(JSON.stringify(result)).not.toContain(secretDetail);
    });

    // Code review: a 400 that names no field the editor has can't be shown on a field.
    it.each([[[]], [['surprise']]])('reports a 400 naming no known field (%j) as a failed save', async (fields) => {
      await expect(api(() => invalid(fields)).studio.updatePost(id, { body: 'x' })).resolves.toEqual({ ok: false, reason: 'failed' });
    });

    it('reports a 400 with no errors list as a failed save', async () => {
      await expect(api(() => problem(400)).studio.updatePost(id, { body: 'x' })).resolves.toEqual({ ok: false, reason: 'failed' });
    });

    it.each([
      [409, { ok: false, reason: 'slug-taken' }],
      [404, { ok: false, reason: 'gone' }],
      [500, { ok: false, reason: 'failed' }],
    ])('maps a %i', async (status, want) => {
      const result = await api(() => problem(status)).studio.updatePost(id, { slug: 'hello' });

      expect(result).toEqual(want);
      expect(JSON.stringify(result)).not.toContain(secretDetail);
    });

    it('refuses a malformed id without a request', async () => {
      const { studio, calls } = api(() => ok());

      await expect(studio.updatePost('../x', { body: 'x' })).resolves.toEqual({ ok: false, reason: 'failed' });
      expect(calls).toEqual([]);
    });
  });

  describe('setPostTags', () => {
    it('sends the whole list with PUT', async () => {
      const { studio, sent } = bodies(() => ok());

      await expect(studio.setPostTags(id, ['Go', 'Rust'])).resolves.toEqual({ ok: true, post });
      expect(sent).toEqual([{ method: 'PUT', url: `http://api.test/studio/posts/${id}/tags`, body: { tags: ['Go', 'Rust'] } }]);
    });

    it('reports its 409 as a tag name taken, never as a slug', async () => {
      await expect(api(() => problem(409)).studio.setPostTags(id, ['foo'])).resolves.toEqual({ ok: false, reason: 'tag-name-taken' });
    });

    it('maps tags.N and tags in a 400 to tags', async () => {
      await expect(api(() => invalid(['tags.0', 'tags'])).studio.setPostTags(id, ['x'])).resolves.toEqual({
        ok: false,
        reason: 'invalid',
        fields: ['tags'],
      });
    });

    it('fails when the API never answers', async () => {
      const hung = ((_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
        })) as typeof globalThis.fetch;

      await expect(createStudioApi({ baseUrl, fetch: hung, timeoutMs: 50 }).setPostTags(id, [])).resolves.toEqual({ ok: false, reason: 'failed' });
    });
  });
});

// The editor's Publish keeps the API's answer, so its dates are the API's
// (improve-studio-editor-usability design.md §8).
describe('the editor’s publish', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const published: Post = {
    id,
    title: 'Plans',
    slug: 'plans',
    status: 'published',
    publishedAt: '2026-12-31T09:00:00.000Z',
    tags: [],
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-31T09:00:00.000Z',
    body: 'Ideas for 2027',
  };

  it('returns the post the API answered with, after a PUT on the publication', async () => {
    const { studio, calls } = api(() => Response.json(published));

    await expect(studio.publishPostForEditor(id)).resolves.toEqual({ ok: true, post: published });
    expect(calls.map((call) => [call.method, call.url])).toEqual([['PUT', `http://api.test/studio/posts/${id}/publication`]]);
  });

  it('counts a 200 whose body isn’t a post as done, with no post', async () => {
    const { studio } = api(() => Response.json({ id }));

    await expect(studio.publishPostForEditor(id)).resolves.toEqual({ ok: true, post: null });
  });

  it('counts a 200 with no JSON as done, with no post', async () => {
    const { studio } = api(() => new Response('ok', { status: 200 }));

    await expect(studio.publishPostForEditor(id)).resolves.toEqual({ ok: true, post: null });
  });

  it('says gone on a 404 and failed on a 500, with nothing from the API', async () => {
    await expect(api(() => problem(404)).studio.publishPostForEditor(id)).resolves.toEqual({ ok: false, reason: 'gone' });
    await expect(api(() => problem(500)).studio.publishPostForEditor(id)).resolves.toEqual({ ok: false });
  });

  it('refuses a malformed id without a request', async () => {
    const { studio, calls } = api(() => Response.json(published));

    await expect(studio.publishPostForEditor('../x')).resolves.toEqual({ ok: false });
    expect(calls).toEqual([]);
  });
});

// add-owner-login specs/studio-sign-in "The session cookie", design.md §7.
describe('the session token', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const token = 'session-token-value';

  /** Records each request's Authorization header, answering with `respond`. */
  function authorizations(respond: () => Response, withToken?: string) {
    const sent: (string | null)[] = [];
    const fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(new Request(input, init).headers.get('authorization'));
      return Promise.resolve(respond());
    }) as typeof globalThis.fetch;
    return { sent, studio: createStudioApi({ baseUrl, fetch, ...(withToken !== undefined && { token: withToken }) }) };
  }

  /** Every call the studio makes, each settled so one failure doesn't stop the rest. */
  async function everyCall(studio: ReturnType<typeof createStudioApi>) {
    const calls: Promise<unknown>[] = [
      studio.listPosts(defaults),
      studio.countPosts(defaults),
      studio.getPost(id),
      studio.createPost({ title: 'Plans', body: 'b' }),
      studio.updatePost(id, { title: 'Plans' }),
      studio.setPostTags(id, ['Go']),
      studio.publishPost(id),
      studio.publishPostForEditor(id),
      studio.unpublishPost(id),
      studio.deletePost(id),
    ];
    return Promise.allSettled(calls);
  }

  it('is sent as Authorization: Bearer on every call', async () => {
    const { sent, studio } = authorizations(() => problem(500), token);
    await everyCall(studio);
    expect(sent).toEqual(Array.from({ length: 10 }, () => `Bearer ${token}`));
  });

  it('is left out when there is none', async () => {
    const { sent, studio } = authorizations(() => problem(500));
    await everyCall(studio);
    expect(sent).toEqual(Array.from({ length: 10 }, () => null));
  });

  it('makes a 401 signed-out for every action, with nothing from the API', async () => {
    const { studio } = authorizations(() => problem(401), token);
    const signedOut = { ok: false, reason: 'signed-out' };
    await expect(studio.publishPost(id)).resolves.toEqual(signedOut);
    await expect(studio.unpublishPost(id)).resolves.toEqual(signedOut);
    await expect(studio.unpublishPost(id, 'gone')).resolves.toEqual(signedOut);
    await expect(studio.deletePost(id)).resolves.toEqual(signedOut);
    await expect(studio.publishPostForEditor(id)).resolves.toEqual(signedOut);
    await expect(studio.createPost({ title: 'Plans', body: 'b' })).resolves.toEqual(signedOut);
    await expect(studio.createPost({ title: 'Plans', body: 'b', slug: 'plans' })).resolves.toEqual(signedOut);
    await expect(studio.updatePost(id, { title: 'Plans' })).resolves.toEqual(signedOut);
    await expect(studio.setPostTags(id, ['Go'])).resolves.toEqual(signedOut);
  });

  it('makes a 401 a SignedOutError for every load, with nothing from the API', async () => {
    const { studio } = authorizations(() => problem(401), token);
    for (const load of [studio.listPosts(defaults), studio.countPosts(defaults), studio.getPost(id)]) {
      const error = await rejection(load);
      expect(error).toBeInstanceOf(SignedOutError);
      expect(error.message).not.toContain(secretDetail);
    }
  });

  it('keeps a 500 a plain failure', async () => {
    const { studio } = authorizations(() => problem(500), token);
    await expect(studio.publishPost(id)).resolves.toEqual({ ok: false });
    await expect(studio.publishPostForEditor(id)).resolves.toEqual({ ok: false });
    await expect(studio.updatePost(id, { title: 'Plans' })).resolves.toEqual({ ok: false, reason: 'failed' });
    for (const load of [studio.listPosts(defaults), studio.countPosts(defaults), studio.getPost(id)]) {
      expect(await rejection(load)).not.toBeInstanceOf(SignedOutError);
    }
  });
});

// add-owner-login design.md §7, §14: with no cookie the studio sends nothing and answers as the API would.
describe('studioApi() and the cookie', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  afterEach(() => {
    cookieJar.session = undefined;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /** Records every request the global fetch gets, answering 500. */
  function stubFetch() {
    const sent: { url: string; authorization: string | null }[] = [];
    vi.stubEnv('API_URL', baseUrl);
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      sent.push({ url: request.url, authorization: request.headers.get('authorization') });
      return Promise.resolve(problem(500));
    });
    return sent;
  }

  it('sends the cookie’s token', async () => {
    const sent = stubFetch();
    cookieJar.session = 'cookie-token';
    await (await studioApi()).deletePost(id);
    expect(sent).toEqual([{ url: `${baseUrl}/studio/posts/${id}`, authorization: 'Bearer cookie-token' }]);
  });

  it('without the cookie answers signed-out, and sends no request', async () => {
    const sent = stubFetch();
    const api = await studioApi();
    await expect(api.deletePost(id)).resolves.toEqual({ ok: false, reason: 'signed-out' });
    await expect(api.updatePost(id, { title: 'Plans' })).resolves.toEqual({ ok: false, reason: 'signed-out' });
    expect(await rejection(api.listPosts(defaults))).toBeInstanceOf(SignedOutError);
    expect(sent).toEqual([]);
  });
});
