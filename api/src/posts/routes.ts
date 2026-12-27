import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import type { FastifyReply } from 'fastify';
import { sendRejectedProblem } from '../problem.js';
import { normalizeTagName, tagSlug } from '../tags/names.js';
import { IdParams, NewPostBody, PostChangesBody, PostListResponse, PostResponse, TagsBody } from './schemas.js';
import type { PostStore } from './store.js';

export interface PostRoutesOptions {
  store: PostStore;
}

function postNotFound(reply: FastifyReply, id: string): FastifyReply {
  return sendRejectedProblem(reply, 404, `No post has the id "${id}".`);
}

function slugTaken(reply: FastifyReply, slug: string): FastifyReply {
  return sendRejectedProblem(reply, 409, `Another post already uses the slug "${slug}".`);
}

// Request types come from the schemas through the TypeBox type provider.
export const postRoutes: FastifyPluginCallbackTypebox<PostRoutesOptions> = (app, { store }, done) => {
  app.get(
    '/posts',
    { schema: { response: { 200: PostListResponse } } },
    async () => ({ items: await store.list() }),
  );

  app.get(
    '/posts/:id',
    { schema: { params: IdParams, response: { 200: PostResponse } } },
    async (request, reply) => {
      const post = await store.get(request.params.id);
      return post ?? postNotFound(reply, request.params.id);
    },
  );

  app.patch(
    '/posts/:id',
    { schema: { params: IdParams, body: PostChangesBody, response: { 200: PostResponse } } },
    async (request, reply) => {
      const result = await store.update(request.params.id, request.body);
      if (result.ok) return result.post;
      if (result.reason === 'slug_taken') return slugTaken(reply, request.body.slug ?? '');
      if (result.reason === 'slug_frozen') {
        return sendRejectedProblem(reply, 409, "The slug of a published post can't change.");
      }
      return postNotFound(reply, request.params.id);
    },
  );

  app.put(
    '/posts/:id/publication',
    { schema: { params: IdParams, response: { 200: PostResponse } } },
    async (request, reply) => {
      const post = await store.publish(request.params.id);
      return post ?? postNotFound(reply, request.params.id);
    },
  );

  app.put(
    '/posts/:id/tags',
    { schema: { params: IdParams, body: TagsBody, response: { 200: PostResponse } } },
    async (request, reply) => {
      const tags = request.body.tags.map((name) => ({ name: normalizeTagName(name), slug: tagSlug(name) }));
      const post = await store.setTags(request.params.id, tags);
      return post ?? postNotFound(reply, request.params.id);
    },
  );

  app.delete(
    '/posts/:id/publication',
    { schema: { params: IdParams } },
    async (request, reply) => {
      const found = await store.unpublish(request.params.id);
      if (!found) return postNotFound(reply, request.params.id);
      return reply.code(204).send();
    },
  );

  app.delete(
    '/posts/:id',
    { schema: { params: IdParams } },
    async (request, reply) => {
      const removed = await store.remove(request.params.id);
      if (!removed) return postNotFound(reply, request.params.id);
      return reply.code(204).send();
    },
  );

  app.post(
    '/posts',
    { schema: { body: NewPostBody, response: { 201: PostResponse } } },
    async (request, reply) => {
      const result = await store.create(request.body);
      if (!result.ok) return slugTaken(reply, request.body.slug);
      return reply.code(201).header('location', `/posts/${result.post.id}`).send(result.post);
    },
  );

  done();
};
