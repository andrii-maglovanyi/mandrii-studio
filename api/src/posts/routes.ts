import type { FastifyPluginCallback, FastifyReply } from 'fastify';
import { sendProblem } from '../problem.js';
import type { NewPost, PostStore } from './store.js';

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
    status: { type: 'string', const: 'draft' },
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
