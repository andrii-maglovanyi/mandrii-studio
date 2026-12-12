import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { createInMemoryPostStore } from './store.js';

const T0 = new Date('2026-12-12T10:00:00.000Z');

function setup() {
  const store = createInMemoryPostStore({ now: () => T0 });
  const app = buildApp({ store });
  return { app, store };
}

const validPost = { title: 'Hello world', slug: 'hello-world', body: 'First post.' };

describe('POST /posts', () => {
  it('valid post returns 201 draft with Location /posts/{id}', async () => {
    const { app } = setup();

    const res = await app.inject({ method: 'POST', url: '/posts', payload: validPost });

    expect(res.statusCode).toBe(201);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const post = res.json<Record<string, unknown>>();
    expect(Object.keys(post).sort()).toEqual(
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
});
