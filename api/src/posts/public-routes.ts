import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import type { FastifyReply } from 'fastify';
import { cursorMessage, sendRejectedProblem } from '../problem.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { PageQuery, PublicPostResponse, PublishedPostListResponse, PublishedPostPageResponse, SlugParams, TagListResponse, TagParams } from './schemas.js';
import type { PostRoutesOptions } from './studio-routes.js';

/** Items per page when the client doesn't choose. */
const defaultLimit = 20;

/** A cursor that passed the schema but doesn't decode, or belongs to another list. */
function badCursor(reply: FastifyReply): FastifyReply {
  return sendRejectedProblem(reply, 400, 'The cursor is invalid.', [{ field: 'cursor', message: cursorMessage }]);
}

/** What any visitor can read: published posts and the tags they carry. Never drafts. */
export const publicPostRoutes: FastifyPluginCallbackTypebox<PostRoutesOptions> = (app, { store }, done) => {
  app.get(
    '/posts',
    { schema: { querystring: PageQuery, response: { 200: PublishedPostPageResponse } } },
    async (request, reply) => {
      const { limit, cursor } = request.query;
      const after = cursor === undefined ? undefined : decodeCursor(cursor, 'posts');
      if (cursor !== undefined && !after) return badCursor(reply);
      const page = await store.listPublishedPosts({ limit: limit === undefined ? defaultLimit : Number(limit), after });
      return { items: page.items, nextCursor: page.next && encodeCursor('posts', page.next) };
    },
  );

  app.get(
    '/posts/:slug',
    { schema: { params: SlugParams, response: { 200: PublicPostResponse } } },
    async (request, reply) => {
      const post = await store.getPublishedPost(request.params.slug);
      // The same answer for an unknown slug and a draft's, so it doesn't reveal drafts.
      return post ?? sendRejectedProblem(reply, 404, `No published post has the slug "${request.params.slug}".`);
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

  done();
};
