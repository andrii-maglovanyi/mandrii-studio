import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import type { FastifyReply } from 'fastify';
import { operation } from '../openapi/operations.js';
import { errors, json } from '../openapi/responses.js';
import { cursorMessage, sendRejectedProblem } from '../problem.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { PageQuery, PublicPostResponse, PublishedPostPageResponse, SlugParams, slugPattern, TagListResponse, TagParams } from './schemas.js';
import type { PageRequest } from './store.js';
import type { PostRoutesOptions } from './studio-routes.js';

/** Items per page when the client doesn't choose. */
const defaultLimit = 20;

const isSlug = new RegExp(slugPattern);

type PageParse = { ok: true; page: PageRequest } | { ok: false };

/** The page a request asks for. Not ok when its cursor doesn't decode or belongs to another list. */
function pageOf(query: { limit?: string; cursor?: string }, scope: string): PageParse {
  const limit = query.limit === undefined ? defaultLimit : Number(query.limit);
  if (query.cursor === undefined) return { ok: true, page: { limit } };
  const after = decodeCursor(query.cursor, scope);
  return after ? { ok: true, page: { limit, after } } : { ok: false };
}

/** A cursor that passed the schema but doesn't decode, or belongs to another list. */
function badCursor(reply: FastifyReply): FastifyReply {
  // The same detail as a cursor the schema rejects (problem.ts).
  return sendRejectedProblem(reply, 400, 'The querystring is invalid.', [{ field: 'cursor', message: cursorMessage }]);
}

/** What any visitor can read: published posts and the tags they carry. Never drafts. */
export const publicPostRoutes: FastifyPluginCallbackTypebox<PostRoutesOptions> = (app, { store }, done) => {
  app.get(
    '/posts',
    {
      schema: {
        ...operation('listPosts', 'public', 'List published posts'),
        querystring: PageQuery,
        response: {
          200: json('A page of published posts, newest first.', PublishedPostPageResponse),
          ...errors({ 400: 'A bad `limit` or `cursor`, a repeated or unknown query parameter.' }),
        },
      },
    },
    async (request, reply) => {
      const parsed = pageOf(request.query, 'posts');
      if (!parsed.ok) return badCursor(reply);
      const page = await store.listPublishedPosts(parsed.page);
      return { items: page.items, nextCursor: page.next && encodeCursor('posts', page.next) };
    },
  );

  app.get(
    '/posts/:slug',
    {
      schema: {
        ...operation('getPost', 'public', 'Read a published post'),
        params: SlugParams,
        response: {
          200: json('The published post.', PublicPostResponse),
          ...errors({ 404: 'No published post has that slug; a draft gets the same answer.' }),
        },
      },
    },
    async (request, reply) => {
      const post = await store.getPublishedPost(request.params.slug);
      // The same answer for an unknown slug and a draft's, so it doesn't reveal drafts.
      return post ?? sendRejectedProblem(reply, 404, `No published post has the slug "${request.params.slug}".`);
    },
  );

  app.get(
    '/tags',
    {
      schema: {
        ...operation('listTags', 'public', 'List tags that published posts carry'),
        response: { 200: json('Tags that published posts carry, with how many each.', TagListResponse), ...errors() },
      },
    },
    async () => ({ items: await store.listPublicTags() }),
  );

  app.get(
    '/tags/:slug/posts',
    {
      schema: {
        ...operation('listPostsWithTag', 'public', 'List published posts with a tag'),
        params: TagParams,
        querystring: PageQuery,
        response: {
          200: json('A page of published posts with the tag, newest first.', PublishedPostPageResponse),
          ...errors({
            400: 'A bad `limit` or `cursor`, a repeated or unknown query parameter.',
            404: 'No published post has the tag (first page only).',
          }),
        },
      },
    },
    async (request, reply) => {
      const { slug } = request.params;
      // The same answer for an unknown tag and one only drafts carry, so it doesn't reveal drafts.
      const noPosts = () => sendRejectedProblem(reply, 404, `No published posts have the tag "${slug}".`);
      // Checked before the cursor, so a malformed slug is a 404 on every page (design.md §6).
      if (!isSlug.test(slug)) return noPosts();
      const scope = `tag:${slug}`;
      const parsed = pageOf(request.query, scope);
      if (!parsed.ok) return badCursor(reply);
      const page = await store.listPublishedPostsWithTag(slug, parsed.page);
      // Only the first page: past a cursor, an empty page just means nothing follows.
      if (page.items.length === 0 && !parsed.page.after) return noPosts();
      return { items: page.items, nextCursor: page.next && encodeCursor(scope, page.next) };
    },
  );

  done();
};
