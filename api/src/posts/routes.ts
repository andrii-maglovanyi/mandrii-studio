import type { FastifyPluginCallback } from 'fastify';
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

const newPostSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    slug: { type: 'string' },
    body: { type: 'string' },
  },
  required: ['title', 'slug', 'body'],
} as const;

export const postRoutes: FastifyPluginCallback<PostRoutesOptions> = (app, { store }, done) => {
  app.post<{ Body: NewPost }>(
    '/posts',
    { schema: { body: newPostSchema, response: { 201: postSchema } } },
    async (request, reply) => {
      const result = await store.create(request.body);
      return reply.code(201).header('location', `/posts/${result.post.id}`).send(result.post);
    },
  );

  done();
};
