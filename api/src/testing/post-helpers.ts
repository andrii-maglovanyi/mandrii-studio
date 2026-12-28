import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';

export const isoTimestamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

export interface PostJson {
  id: string;
  title: string | null;
  slug: string;
  body: string;
  status: 'draft' | 'published';
  publishedAt: string | null;
  tags: { slug: string; name: string }[];
  createdAt: string;
  updatedAt: string;
}

/** Creates a draft through the API and returns it. */
export async function createDraft(app: FastifyInstance, slug = 'hello-world'): Promise<PostJson> {
  const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { title: `Post ${slug}`, slug, body: '' } });
  expect(res.statusCode).toBe(201);
  return res.json<PostJson>();
}

/** Creates a draft without a title through the API and returns it. */
export async function createUntitledDraft(app: FastifyInstance, slug = 'sea-walk'): Promise<PostJson> {
  const res = await app.inject({ method: 'POST', url: '/studio/posts', payload: { slug, body: 'Went to the sea today.' } });
  expect(res.statusCode).toBe(201);
  return res.json<PostJson>();
}

export async function readPost(app: FastifyInstance, id: string): Promise<PostJson> {
  const res = await app.inject({ method: 'GET', url: `/studio/posts/${id}` });
  expect(res.statusCode).toBe(200);
  return res.json<PostJson>();
}

/** Asserts a 404 problem+json. */
export function expectNotFound(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(404);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.json()).toMatchObject({ type: 'about:blank', title: 'Not Found', status: 404 });
}

/** Ids no post can have: a well-formed unknown id, plain text, and a NUL. */
export const unknownIds = ['00000000-0000-4000-8000-000000000000', 'abc', '%00'];
