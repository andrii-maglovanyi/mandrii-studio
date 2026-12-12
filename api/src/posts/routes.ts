import type { FastifyPluginCallback, FastifyReply } from 'fastify';
import { sendProblem } from '../problem.js';
import type { NewPost, PostChanges, PostStore } from './store.js';

export interface PostRoutesOptions {
  store: PostStore;
}

const postSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    slug: { type: 'string' },
    body: { type: 'string' },
    // No `const` here: Fastify's serializer would write the const value no
    // matter what the handler returned, hiding a wrong status.
    status: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: ['id', 'title', 'slug', 'body', 'status', 'createdAt', 'updatedAt'],
  additionalProperties: false,
} as const;

// Field rules from specs/posts "Post field rules". `pattern` messages are
// replaced with readable ones in problem.ts.
const postFieldSchemas = {
  title: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' },
  slug: { type: 'string', minLength: 1, maxLength: 100, pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' },
  body: { type: 'string', maxLength: 100_000 },
} as const;

const newPostSchema = {
  type: 'object',
  properties: postFieldSchemas,
  required: ['title', 'slug', 'body'],
  additionalProperties: false,
} as const;

const postChangesSchema = {
  type: 'object',
  properties: postFieldSchemas,
  // An empty change is almost certainly a client bug (design.md §6).
  minProperties: 1,
  additionalProperties: false,
} as const;

interface IdParams {
  id: string;
}

// Ids are opaque: any string is accepted, and an unknown one is a 404.
const idParamsSchema = {
  type: 'object',
  properties: { id: { type: 'string' } },
  required: ['id'],
} as const;

function postNotFound(reply: FastifyReply, id: string): FastifyReply {
  return sendProblem(reply, 404, `No post has the id "${id}".`);
}

function slugTaken(reply: FastifyReply, slug: string): FastifyReply {
  return sendProblem(reply, 409, `Another post already uses the slug "${slug}".`);
}

export const postRoutes: FastifyPluginCallback<PostRoutesOptions> = (app, { store }, done) => {
  app.get(
    '/posts',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            properties: { items: { type: 'array', items: postSchema } },
            required: ['items'],
            additionalProperties: false,
          },
        },
      },
    },
    async () => ({ items: await store.list() }),
  );

  app.get<{ Params: IdParams }>(
    '/posts/:id',
    { schema: { params: idParamsSchema, response: { 200: postSchema } } },
    async (request, reply) => {
      const post = await store.get(request.params.id);
      return post ?? postNotFound(reply, request.params.id);
    },
  );

  app.patch<{ Params: IdParams; Body: PostChanges }>(
    '/posts/:id',
    { schema: { params: idParamsSchema, body: postChangesSchema, response: { 200: postSchema } } },
    async (request, reply) => {
      const result = await store.update(request.params.id, request.body);
      if (result.ok) return result.post;
      if (result.reason === 'slug_taken') return slugTaken(reply, request.body.slug ?? '');
      return postNotFound(reply, request.params.id);
    },
  );

  app.delete<{ Params: IdParams }>(
    '/posts/:id',
    { schema: { params: idParamsSchema } },
    async (request, reply) => {
      const removed = await store.remove(request.params.id);
      if (!removed) return postNotFound(reply, request.params.id);
      return reply.code(204).send();
    },
  );

  app.post<{ Body: NewPost }>(
    '/posts',
    { schema: { body: newPostSchema, response: { 201: postSchema } } },
    async (request, reply) => {
      const result = await store.create(request.body);
      if (!result.ok) return slugTaken(reply, request.body.slug);
      return reply.code(201).header('location', `/posts/${result.post.id}`).send(result.post);
    },
  );

  done();
};
