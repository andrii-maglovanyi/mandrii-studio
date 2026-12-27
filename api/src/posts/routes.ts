import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import type { FastifyReply } from 'fastify';
import { type FieldError, sendRejectedProblem } from '../problem.js';
import { parseTagName } from '../tags/names.js';
import { IdParams, NewPostBody, PostChangesBody, PostListResponse, PostResponse, PublishedPostListResponse, TagListResponse, TagParams, TagsBody } from './schemas.js';
import type { NewTag, PostStore } from './store.js';

export interface PostRoutesOptions {
  store: PostStore;
}

function postNotFound(reply: FastifyReply, id: string): FastifyReply {
  return sendRejectedProblem(reply, 404, `No post has the id "${id}".`);
}

function slugTaken(reply: FastifyReply, slug: string): FastifyReply {
  return sendRejectedProblem(reply, 409, `Another post already uses the slug "${slug}".`);
}

/** A post carries at most this many different tags. */
const maxTagsPerPost = 5;

type ParsedTags = { ok: true; tags: NewTag[] } | { ok: false; errors: FieldError[] };

/**
 * Checks every name (naming each bad one by its position), drops repeats by
 * slug (the first spelling wins), and enforces the limit on what is left.
 */
function parseTagNames(names: string[]): ParsedTags {
  const errors: FieldError[] = [];
  const bySlug = new Map<string, NewTag>();
  for (const [index, raw] of names.entries()) {
    const parsed = parseTagName(raw);
    if (!parsed.ok) {
      errors.push({ field: `tags.${String(index)}`, message: parsed.message });
    } else if (!bySlug.has(parsed.slug)) {
      bySlug.set(parsed.slug, { name: parsed.name, slug: parsed.slug });
    }
  }
  if (errors.length === 0 && bySlug.size > maxTagsPerPost) {
    errors.push({ field: 'tags', message: `must name at most ${String(maxTagsPerPost)} different tags` });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, tags: [...bySlug.values()] };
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

  app.get(
    '/tags',
    { schema: { response: { 200: TagListResponse } } },
    async () => ({ items: await store.listPublicTags() }),
  );

  app.get(
    '/tags/:slug/posts',
    { schema: { params: TagParams, response: { 200: PublishedPostListResponse } } },
    async (request, reply) => {
      const items = await store.listPublishedPostsWithTag(request.params.slug);
      // The same answer for an unknown tag and one only drafts carry, so it doesn't reveal drafts.
      if (items.length === 0) {
        return sendRejectedProblem(reply, 404, `No published posts have the tag "${request.params.slug}".`);
      }
      return { items };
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
      const parsed = parseTagNames(request.body.tags);
      if (!parsed.ok) return sendRejectedProblem(reply, 400, 'The tags are invalid.', parsed.errors);
      const result = await store.setTags(request.params.id, parsed.tags);
      if (result.ok) return result.post;
      if (result.reason === 'name_taken') {
        return sendRejectedProblem(reply, 409, 'A tag with the same name already exists under another slug.');
      }
      return postNotFound(reply, request.params.id);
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
