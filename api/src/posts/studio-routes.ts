import { createHash } from 'node:crypto';
import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import type { FastifyReply } from 'fastify';
import { operation } from '../openapi/operations.js';
import { bodyErrors, ownerErrors, json, noBody } from '../openapi/responses.js';
import { cursorMessage, type FieldError, sendRejectedProblem } from '../problem.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { parseTagName } from '../tags/names.js';
import {
  IdParams,
  NewPostBody,
  PostChangesBody,
  PostResponse,
  StudioPostCountsQuery,
  StudioPostCountsResponse,
  StudioPostPageResponse,
  StudioPostQuery,
  studioCursorMaxLength,
  TagsBody,
} from './schemas.js';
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

/** Posts per page of the owner's list when the client doesn't choose. */
const defaultLimit = 20;

/**
 * The list a studio cursor belongs to: every option that shapes the list, with
 * defaults filled in, so a cursor only works on the same query (design.md §4).
 * A search adds the SHA-256 of `q` exactly as sent (add-studio-search-and-counts
 * design.md §5): it keeps the cursor short, and without `q` the scope, and so
 * every cursor issued before, is unchanged.
 */
function studioScope(query: { status?: string; tag?: string; q?: string; sort: string; order: string }): string {
  const scope = `studio:${query.status ?? ''}:${query.tag ?? ''}:${query.sort}:${query.order}`;
  return query.q === undefined ? scope : `${scope}:${createHash('sha256').update(query.q).digest('base64url')}`;
}

/**
 * The words of a studio search (design.md §3): `q` split at whitespace, the
 * same `\s` the schema's pattern uses, each word once. Every word must match
 * anyway, so a repeat would only add work.
 */
function searchWords(q: string): string[] {
  return [...new Set(q.split(/\s+/).filter((word) => word !== ''))];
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

/**
 * The owner's post routes. app.ts registers them under the `/studio` prefix, so
 * one hook there can protect all of them once the owner signs in.
 * Request types come from the schemas through the TypeBox type provider.
 */
export const studioPostRoutes: FastifyPluginCallbackTypebox<PostRoutesOptions> = (app, { store }, done) => {
  app.get(
    '/posts',
    {
      schema: {
        ...operation('listStudioPosts', 'studio', 'List posts, drafts included'),
        querystring: StudioPostQuery,
        response: {
          200: json("A page of posts of every status, without bodies, by the studio date (a published post's publication, a draft's last update), newest first.", StudioPostPageResponse),
          ...ownerErrors({ 400: 'A bad `limit`, `cursor`, `status`, `tag`, `q`, `sort` or `order`, a cursor from another query, a repeated or unknown query parameter.' }),
        },
      },
    },
    async (request, reply) => {
      const query = { ...request.query, sort: request.query.sort ?? 'date', order: request.query.order ?? 'desc' };
      const scope = studioScope(query);
      const limit = query.limit === undefined ? defaultLimit : Number(query.limit);
      let after;
      if (query.cursor !== undefined) {
        // Only a list sorted by publishedAt can end a page on a post with no date;
        // one sorted by title ends on a title, or on an untitled post.
        const maxLength = studioCursorMaxLength;
        after =
          query.sort === 'title'
            ? decodeCursor(query.cursor, scope, { value: 'title', maxLength })
            : decodeCursor(query.cursor, scope, { nullable: query.sort === 'publishedAt', maxLength });
        // The same answer as a cursor the schema rejects (problem.ts).
        if (!after) return sendRejectedProblem(reply, 400, 'The querystring is invalid.', [{ field: 'cursor', message: cursorMessage }]);
      }
      const { status, tag, sort, order } = query;
      const words = query.q === undefined ? undefined : searchWords(query.q);
      const page = await store.listStudioPosts({ limit, after, status, tag, words, sort, order });
      return { items: page.items, nextCursor: page.next && encodeCursor(scope, page.next) };
    },
  );

  // A static path, so Fastify's router tries it before `/posts/:id` (design.md §6).
  app.get(
    '/posts/counts',
    {
      schema: {
        ...operation('countStudioPosts', 'studio', 'Count posts per status'),
        querystring: StudioPostCountsQuery,
        response: {
          200: json('How many posts have each status.', StudioPostCountsResponse),
          ...ownerErrors({ 400: 'A bad `tag` or `q`, a repeated or unknown query parameter.' }),
        },
      },
    },
    async (request) => {
      const { tag, q } = request.query;
      return store.countStudioPosts({ tag, words: q === undefined ? undefined : searchWords(q) });
    },
  );

  app.get(
    '/posts/:id',
    {
      schema: {
        ...operation('getStudioPost', 'studio', 'Read a post'),
        params: IdParams,
        response: {
          200: json('The post.', PostResponse),
          ...ownerErrors({ 404: 'No post has that id.' }),
        },
      },
    },
    async (request, reply) => {
      const post = await store.get(request.params.id);
      return post ?? postNotFound(reply, request.params.id);
    },
  );

  app.patch(
    '/posts/:id',
    {
      schema: {
        ...operation('updatePost', 'studio', 'Change some fields of a post'),
        params: IdParams,
        body: PostChangesBody,
        response: {
          200: json('The post with the sent fields changed.', PostResponse),
          ...ownerErrors({
            ...bodyErrors,
            404: 'No post has that id.',
            409: 'Another post uses the slug, or the post is published and its slug can’t change.',
          }),
        },
      },
    },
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
    {
      schema: {
        ...operation('publishPost', 'studio', 'Publish a post'),
        params: IdParams,
        response: {
          200: json('The published post. The first call sets `publishedAt`; a later call changes nothing.', PostResponse),
          ...ownerErrors({ 404: 'No post has that id.' }),
        },
      },
    },
    async (request, reply) => {
      const post = await store.publish(request.params.id);
      return post ?? postNotFound(reply, request.params.id);
    },
  );

  app.put(
    '/posts/:id/tags',
    {
      schema: {
        ...operation('setPostTags', 'studio', 'Set the tags of a post'),
        params: IdParams,
        body: TagsBody,
        response: {
          200: json('The post carrying exactly the given tags.', PostResponse),
          ...ownerErrors({
            ...bodyErrors,
            400: 'The body is invalid, or a tag name is invalid (`errors` names each one by position).',
            404: 'No post has that id.',
            409: 'A tag with the same name already exists under another slug.',
          }),
        },
      },
    },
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
    {
      schema: {
        ...operation('unpublishPost', 'studio', 'Turn a post back into a draft'),
        params: IdParams,
        response: {
          204: noBody('The post is a draft again; `publishedAt` is kept. Repeating it is fine.'),
          ...ownerErrors({ 404: 'No post has that id.' }),
        },
      },
    },
    async (request, reply) => {
      const found = await store.unpublish(request.params.id);
      if (!found) return postNotFound(reply, request.params.id);
      return reply.code(204).send();
    },
  );

  app.delete(
    '/posts/:id',
    {
      schema: {
        ...operation('deletePost', 'studio', 'Delete a post'),
        params: IdParams,
        response: {
          204: noBody('The post is deleted.'),
          ...ownerErrors({ 404: 'No post has that id.' }),
        },
      },
    },
    async (request, reply) => {
      const removed = await store.remove(request.params.id);
      if (!removed) return postNotFound(reply, request.params.id);
      return reply.code(204).send();
    },
  );

  app.post(
    '/posts',
    {
      schema: {
        ...operation('createPost', 'studio', 'Create a draft post'),
        body: NewPostBody,
        response: {
          201: {
            ...json('The new draft.', PostResponse),
            headers: { Location: { type: 'string', description: 'The path of the new post, `/studio/posts/{id}`.' } },
          },
          ...ownerErrors({ ...bodyErrors, 409: 'Another post already uses the sent slug, or, without one, no free slug was found after five tries.' }),
        },
      },
    },
    async (request, reply) => {
      // Leaving the title out creates an untitled post, the same as null.
      const result = await store.create({ ...request.body, title: request.body.title ?? null });
      if (!result.ok) {
        // Without a sent slug the store chose one and lost every race for it (specs/posts "No free slug found").
        if (request.body.slug === undefined) return sendRejectedProblem(reply, 409, "Couldn't choose a free slug for the post. Try again.");
        return slugTaken(reply, request.body.slug);
      }
      return reply.code(201).header('location', `/studio/posts/${result.post.id}`).send(result.post);
    },
  );

  done();
};
