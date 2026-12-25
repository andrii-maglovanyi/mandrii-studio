import type { LightMyRequestResponse } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { captureLogs } from '../testing/capture-logs.js';
import { createInMemoryPostStore, type Post, type PostStore } from './store.js';

const T0 = new Date('2026-12-12T10:00:00.000Z');

function setup() {
  let current = T0;
  const store = createInMemoryPostStore({ now: () => current });
  const app = buildApp({ store });
  const advanceClock = (ms: number) => {
    current = new Date(current.getTime() + ms);
    return current;
  };
  return { app, store, advanceClock };
}

const validPost = { title: 'Hello world', slug: 'hello-world', body: 'First post.' };

interface ProblemBody {
  type: string;
  title: string;
  status: number;
  detail: string;
  errors?: { field: string; message: string }[];
}

/** Asserts a 400 problem+json whose `errors` name exactly `fields`, one entry each. */
function expectValidationProblem(res: LightMyRequestResponse, fields: string[]) {
  expect(res.statusCode).toBe(400);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  const problem = res.json<ProblemBody>();
  expect(problem).toMatchObject({ type: 'about:blank', title: 'Bad Request', status: 400 });
  expect(problem.detail).toEqual(expect.any(String));
  expect(problem.errors?.map((e) => e.field).toSorted((a, b) => a.localeCompare(b))).toEqual(
    fields.toSorted((a, b) => a.localeCompare(b)),
  );
  for (const error of problem.errors ?? []) {
    expect(error.message).toEqual(expect.any(String));
    expect(error.message.length).toBeGreaterThan(0);
  }
}

describe('POST /posts', () => {
  it('valid post returns 201 draft with Location /posts/{id}', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/posts', payload: validPost });

    expect(res.statusCode).toBe(201);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const post = res.json<Record<string, unknown>>();
    expect(Object.keys(post).toSorted((a, b) => a.localeCompare(b))).toEqual(
      ['body', 'createdAt', 'id', 'slug', 'status', 'title', 'updatedAt'],
    );
    expect(post).toMatchObject({
      ...validPost,
      status: 'draft',
      createdAt: T0.toISOString(),
      updatedAt: T0.toISOString(),
    });
    expect(post.id).toEqual(expect.any(String));
    expect(res.headers.location).toBe(`/posts/${String(post.id)}`);
  });

  it('accepts an empty body', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/posts', payload: { ...validPost, body: '' } });

    expect(res.statusCode).toBe(201);
  });

  describe('rejects invalid input with 400 and stores nothing', () => {
    async function postAndExpectNothingStored(payload: unknown, fields: string[]) {
      const { app, store } = setup();
      const res = await app.inject({ method: 'POST', url: '/posts', payload: payload as object });
      expectValidationProblem(res, fields);
      expect(await store.list()).toEqual([]);
    }

    it('lists each missing field for an empty object', async () => {
      await postAndExpectNothingStored({}, ['title', 'slug', 'body']);
    });

    it.each(['Hello World', '-hello', 'hello-', 'hello--world', 'héllo', '', 'a'.repeat(101)])(
      'rejects slug %j',
      async (slug) => {
        await postAndExpectNothingStored({ ...validPost, slug }, ['slug']);
      },
    );

    it('accepts a 100-character slug', async () => {
      const { app } = setup();
      const res = await app.inject({ method: 'POST', url: '/posts', payload: { ...validPost, slug: 'a'.repeat(100) } });
      expect(res.statusCode).toBe(201);
    });

    it.each(['', '   ', '\t\n', 'a'.repeat(201)])('rejects title %j', async (title) => {
      await postAndExpectNothingStored({ ...validPost, title }, ['title']);
    });

    it('rejects a body over 100 000 characters', async () => {
      await postAndExpectNothingStored({ ...validPost, body: 'a'.repeat(100_001) }, ['body']);
    });

    it.each(['status', 'id', 'createdAt'])('rejects the unknown or read-only field %s', async (field) => {
      await postAndExpectNothingStored({ ...validPost, [field]: 'x' }, [field]);
    });

    it('does not coerce a number title to a string', async () => {
      await postAndExpectNothingStored({ ...validPost, title: 123 }, ['title']);
    });

    it('rejects a JSON body that is not an object', async () => {
      await postAndExpectNothingStored(['not', 'an', 'object'], ['']);
    });
  });

  it.each([
    ['slug', { ...validPost, slug: 'Bad Slug' }],
    ['title', { ...validPost, title: '   ' }],
  ])('explains the %s rule in words, not as a regex', async (field, payload) => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/posts', payload });

    const error = res.json<ProblemBody>().errors?.find((e) => e.field === field);
    expect(error?.message).toBeDefined();
    expect(error?.message).not.toMatch(/pattern|\\S|\^\[/);
  });

  it('duplicate slug returns 409 and creates nothing', async () => {
    const { app, store } = setup();
    const first = await app.inject({ method: 'POST', url: '/posts', payload: validPost });
    expect(first.statusCode).toBe(201);

    const res = await app.inject({
      method: 'POST',
      url: '/posts',
      payload: { title: 'Another', slug: validPost.slug, body: 'Different body.' },
    });

    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Conflict', status: 409 });
    expect(res.json<ProblemBody>().detail).toContain('hello-world');
    expect(await store.list()).toEqual([first.json()]);
  });

  it('rejects a JSON content type with an empty body with 400 problem+json', async () => {
    const { app, store } = setup();

    const res = await app.inject({
      method: 'POST',
      url: '/posts',
      headers: { 'content-type': 'application/json' },
    });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(await store.list()).toEqual([]);
  });

  it('rejects malformed JSON with 400 problem+json', async () => {
    const { app, store } = setup();

    const res = await app.inject({
      method: 'POST',
      url: '/posts',
      headers: { 'content-type': 'application/json' },
      payload: '{"title": ',
    });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Bad Request', status: 400 });
    expect(await store.list()).toEqual([]);
  });
});

async function createPost(app: ReturnType<typeof setup>['app'], overrides: Partial<typeof validPost> = {}) {
  const res = await app.inject({ method: 'POST', url: '/posts', payload: { ...validPost, ...overrides } });
  expect(res.statusCode).toBe(201);
  return res.json<Record<string, unknown>>();
}

describe('GET /posts', () => {
  it('returns empty items when there are no posts', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'GET', url: '/posts' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual({ items: [] });
  });

  it('lists posts oldest first', async () => {
    const { app } = setup();
    const a = await createPost(app, { slug: 'post-a', title: 'A' });
    const b = await createPost(app, { slug: 'post-b', title: 'B' });

    const res = await app.inject({ method: 'GET', url: '/posts' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [a, b] });
  });
});

function expectNotFoundProblem(res: LightMyRequestResponse) {
  expect(res.statusCode).toBe(404);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Not Found', status: 404 });
}

describe('GET /posts/{id}', () => {
  it('returns the post', async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({ method: 'GET', url: `/posts/${String(post.id)}` });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual(post);
  });

  it.each(['00000000-0000-4000-8000-000000000000', 'not-a-uuid'])(
    'returns 404 for unknown id %s',
    async (id) => {
      const { app } = setup();
      await createPost(app);

      const res = await app.inject({ method: 'GET', url: `/posts/${id}` });

      expectNotFoundProblem(res);
    },
  );
});

describe('DELETE /posts/{id}', () => {
  it('returns 204, then GET is 404 and the list omits it, and a repeated DELETE is 404', async () => {
    const { app } = setup();
    const keep = await createPost(app, { slug: 'keep' });
    const post = await createPost(app);
    const url = `/posts/${String(post.id)}`;

    const res = await app.inject({ method: 'DELETE', url });

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expectNotFoundProblem(await app.inject({ method: 'GET', url }));
    expect((await app.inject({ method: 'GET', url: '/posts' })).json()).toEqual({ items: [keep] });
    expectNotFoundProblem(await app.inject({ method: 'DELETE', url }));
  });

  it('accepts a JSON content type with an empty body', async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({
      method: 'DELETE',
      url: `/posts/${String(post.id)}`,
      headers: { 'content-type': 'application/json' },
    });

    expect(res.statusCode).toBe(204);
  });

  it('slug of a deleted post can be reused', async () => {
    const { app } = setup();
    const post = await createPost(app);
    expect((await app.inject({ method: 'DELETE', url: `/posts/${String(post.id)}` })).statusCode).toBe(204);

    const res = await app.inject({ method: 'POST', url: '/posts', payload: validPost });

    expect(res.statusCode).toBe(201);
  });
});

describe('PATCH /posts/{id}', () => {
  it('title only leaves slug and body unchanged and moves updatedAt', async () => {
    const { app, advanceClock } = setup();
    const post = await createPost(app);
    const later = advanceClock(60_000);
    const url = `/posts/${String(post.id)}`;

    const res = await app.inject({ method: 'PATCH', url, payload: { title: 'New title' } });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const expected = { ...post, title: 'New title', updatedAt: later.toISOString() };
    expect(res.json()).toEqual(expected);
    expect((await app.inject({ method: 'GET', url })).json()).toEqual(expected);
  });

  it('changes slug and body together', async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({
      method: 'PATCH',
      url: `/posts/${String(post.id)}`,
      payload: { slug: 'new-slug', body: '' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: post.id, title: post.title, slug: 'new-slug', body: '' });
  });

  it("with the post's own slug returns 200", async () => {
    const { app } = setup();
    const post = await createPost(app);

    const res = await app.inject({
      method: 'PATCH',
      url: `/posts/${String(post.id)}`,
      payload: { slug: post.slug },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: post.id, slug: post.slug });
  });
});

describe('PATCH /posts/{id} errors leave the post unchanged', () => {
  async function setupWithPost() {
    const ctx = setup();
    const post = await createPost(ctx.app);
    ctx.advanceClock(60_000);
    const url = `/posts/${String(post.id)}`;
    const expectUnchanged = async () => {
      expect((await ctx.app.inject({ method: 'GET', url })).json()).toEqual(post);
    };
    return { ...ctx, post, url, expectUnchanged };
  }

  it('returns 404 for an unknown id', async () => {
    const { app, expectUnchanged } = await setupWithPost();

    const res = await app.inject({ method: 'PATCH', url: '/posts/not-a-post', payload: { title: 'X' } });

    expectNotFoundProblem(res);
    await expectUnchanged();
  });

  it('returns 400 for an empty object', async () => {
    const { app, url, expectUnchanged } = await setupWithPost();

    const res = await app.inject({ method: 'PATCH', url, payload: {} });

    expectValidationProblem(res, ['']);
    await expectUnchanged();
  });

  it.each([
    [{ slug: 'Bad Slug' }, ['slug']],
    [{ title: '   ' }, ['title']],
    [{ title: null }, ['title']],
    [{ body: 42 }, ['body']],
    [{ title: 'Fine', slug: '-bad' }, ['slug']],
  ])('returns 400 for invalid value %j', async (payload, fields) => {
    const { app, url, expectUnchanged } = await setupWithPost();

    const res = await app.inject({ method: 'PATCH', url, payload });

    expectValidationProblem(res, fields);
    await expectUnchanged();
  });

  it.each(['status', 'id', 'createdAt', 'updatedAt'])('returns 400 for the field %s', async (field) => {
    const { app, url, expectUnchanged } = await setupWithPost();

    const res = await app.inject({ method: 'PATCH', url, payload: { title: 'X', [field]: 'x' } });

    expectValidationProblem(res, [field]);
    await expectUnchanged();
  });

  it('returns 409 when another post has the slug', async () => {
    const { app } = setup();
    await createPost(app, { slug: 'first' });
    const second = await createPost(app, { slug: 'second', title: 'Second' });
    const url = `/posts/${String(second.id)}`;

    const res = await app.inject({ method: 'PATCH', url, payload: { slug: 'first', title: 'Changed' } });

    expect(res.statusCode).toBe(409);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Conflict', status: 409 });
    expect((await app.inject({ method: 'GET', url })).json()).toEqual(second);
  });
});

describe('problem bodies carry instance', () => {
  it('validation error has instance /posts', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/posts', payload: {} });

    expect(res.json()).toMatchObject({ status: 400, instance: '/posts' });
  });

  it('409 has instance /posts', async () => {
    const { app } = setup();
    await createPost(app);

    const res = await app.inject({ method: 'POST', url: '/posts', payload: validPost });

    expect(res.json()).toMatchObject({ status: 409, instance: '/posts' });
  });

  it('404 for an unknown post has its path as instance', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'GET', url: '/posts/nope' });

    expect(res.json()).toMatchObject({ status: 404, instance: '/posts/nope' });
  });
});

describe('internal fields never leave the server', () => {
  // The real store, with an internal field added to every post it returns,
  // as a database row might carry one. Only the response schema stands
  // between that field and the client.
  function leakyStore(): PostStore {
    const inner = createInMemoryPostStore({ now: () => T0 });
    const withNote = (post: Post): Post => Object.assign({ internalNote: 'do not publish' }, post);
    return {
      list: async () => (await inner.list()).map(withNote),
      get: async (id) => {
        const post = await inner.get(id);
        return post && withNote(post);
      },
      create: async (input) => {
        const result = await inner.create(input);
        return result.ok ? { ok: true, post: withNote(result.post) } : result;
      },
      update: async (id, changes) => {
        const result = await inner.update(id, changes);
        return result.ok ? { ok: true, post: withNote(result.post) } : result;
      },
      remove: (id) => inner.remove(id),
    };
  }

  it('drops a field the store adds from create, list, get and patch', async () => {
    const app = buildApp({ store: leakyStore() });

    const created = await app.inject({ method: 'POST', url: '/posts', payload: validPost });
    const id = created.json<{ id: string }>().id;
    const responses = [
      created,
      await app.inject({ method: 'GET', url: '/posts' }),
      await app.inject({ method: 'GET', url: `/posts/${id}` }),
      await app.inject({ method: 'PATCH', url: `/posts/${id}`, payload: { title: 'Changed' } }),
    ];

    expect(responses.map((res) => res.statusCode)).toEqual([201, 200, 200, 200]);
    for (const res of responses) {
      expect(res.body).not.toContain('internalNote');
      expect(res.body).not.toContain('do not publish');
    }
  });
});

describe('a body with thousands of unknown fields', () => {
  it('gets 20 errors, a detail with the total and a small body', async () => {
    const app = buildApp();
    const payload: Record<string, string> = { title: 'Hello', slug: 'hello', body: '' };
    for (let i = 0; i < 10_000; i++) payload[`extra${i}`] = 'x';

    const res = await app.inject({ method: 'POST', url: '/posts', payload });

    expect(res.statusCode).toBe(400);
    const problem = res.json<{ detail: string; errors: { field: string }[] }>();
    expect(problem.errors).toHaveLength(20);
    expect(problem.errors[0]).toMatchObject({ field: 'extra0' });
    expect(problem.detail).toBe('The body has 10000 invalid fields; the first 20 are listed.');
    expect(res.body.length).toBeLessThan(4_000);
  });
});

describe('the errors cap at its edge', () => {
  function withUnknownFields(count: number) {
    const payload: Record<string, string> = { title: 'Hello', slug: 'hello', body: '' };
    for (let i = 0; i < count; i++) payload[`extra${i}`] = 'x';
    return payload;
  }

  it('lists all 20 with the plain detail when exactly 20 fields are invalid', async () => {
    const res = await buildApp().inject({ method: 'POST', url: '/posts', payload: withUnknownFields(20) });

    expect(res.json()).toMatchObject({ detail: 'The body is invalid.' });
    expect(res.json<{ errors: unknown[] }>().errors).toHaveLength(20);
  });

  it('lists 20 and gives the total when 21 fields are invalid', async () => {
    const res = await buildApp().inject({ method: 'POST', url: '/posts', payload: withUnknownFields(21) });

    expect(res.json()).toMatchObject({ detail: 'The body has 21 invalid fields; the first 20 are listed.' });
    expect(res.json<{ errors: unknown[] }>().errors).toHaveLength(20);
  });
});

describe('route rejections in the log', () => {
  const rejected = (lines: Record<string, unknown>[]) => lines.filter((line) => line.msg === 'request rejected');
  const post = { title: 'Hello', slug: 'hello', body: '' };

  it('a missing post logs exactly one rejection line with 404 and the path', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ logger });

    await app.inject({ method: 'GET', url: '/posts/not-there' });

    expect(rejected(lines)).toMatchObject([{ status: 404, path: '/posts/not-there' }]);
  });

  it('a taken slug logs exactly one rejection line with 409', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ logger });
    await app.inject({ method: 'POST', url: '/posts', payload: post });

    await app.inject({ method: 'POST', url: '/posts', payload: post });

    expect(rejected(lines)).toMatchObject([{ status: 409, path: '/posts' }]);
  });

  it('a validation error still logs exactly one rejection line', async () => {
    const { logger, lines } = captureLogs();
    const app = buildApp({ logger });

    await app.inject({ method: 'POST', url: '/posts', payload: {} });

    expect(rejected(lines)).toHaveLength(1);
  });
});

describe('a very long unknown field name', () => {
  it('comes back cut to 200 characters in a small body', async () => {
    const name = 'a'.repeat(900_000);
    const payload = { title: 'Hello', slug: 'hello', body: '', [name]: 'x' };

    const res = await buildApp().inject({ method: 'POST', url: '/posts', payload });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ errors: { field: string }[] }>().errors).toEqual([{ field: 'a'.repeat(200), message: 'is not an allowed field' }]);
    expect(res.body.length).toBeLessThan(2_000);
  });

  it('still counts two long names with the same start as two fields', async () => {
    const start = 'a'.repeat(300);
    const payload = { title: 'Hello', slug: 'hello', body: '', [`${start}1`]: 'x', [`${start}2`]: 'x' };

    const res = await buildApp().inject({ method: 'POST', url: '/posts', payload });

    expect(res.json<{ errors: unknown[] }>().errors).toHaveLength(2);
  });
});

// Postgres can't store U+0000 in text, so it's rejected at validation rather
// than failing in the database as a 500 (posts spec, "Post field rules").
describe('the NUL character', () => {
  const nul = '\u0000';

  function messageFor(res: LightMyRequestResponse, field: string): string | undefined {
    return res.json<ProblemBody>().errors?.find((e) => e.field === field)?.message;
  }

  it('POST with a title containing NUL gives 400 naming title, and no post is created', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'POST', url: '/posts', payload: { ...validPost, title: `Hello${nul}` } });
    expectValidationProblem(res, ['title']);
    expect(messageFor(res, 'title')).toContain('NUL');
    const list = await app.inject({ method: 'GET', url: '/posts' });
    expect(list.json()).toEqual({ items: [] });
  });

  it('PATCH with a body containing NUL gives 400 naming body, and the post is unchanged', async () => {
    const { app } = setup();
    const created = await app.inject({ method: 'POST', url: '/posts', payload: validPost });
    const { id } = created.json<Post>();
    const res = await app.inject({ method: 'PATCH', url: `/posts/${id}`, payload: { body: `a${nul}b` } });
    expectValidationProblem(res, ['body']);
    expect(messageFor(res, 'body')).toContain('NUL');
    const after = await app.inject({ method: 'GET', url: `/posts/${id}` });
    expect(after.json()).toEqual(created.json());
  });

  it('a slug containing NUL gives 400 naming slug', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'POST', url: '/posts', payload: { ...validPost, slug: `hello${nul}` } });
    expectValidationProblem(res, ['slug']);
  });

  it('still accepts a title with a visible character and no NUL', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'POST', url: '/posts', payload: { ...validPost, title: ' x ' } });
    expect(res.statusCode).toBe(201);
  });
});
