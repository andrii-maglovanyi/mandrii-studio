import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { sendRejectedProblem } from '../problem.js';
import { PublishedPostListResponse, TagListResponse, TagParams } from './schemas.js';
import type { PostRoutesOptions } from './studio-routes.js';

/** What any visitor can read: published posts and the tags they carry. Never drafts. */
export const publicPostRoutes: FastifyPluginCallbackTypebox<PostRoutesOptions> = (app, { store }, done) => {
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
