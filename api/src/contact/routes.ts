import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import type { ContactConfig } from '../config.js';
import { ContactBody } from './schemas.js';
import type { ContactStore } from './store.js';

/** What `buildApp` needs for POST /contact. */
export interface ContactOptions {
  store: ContactStore;
  config: ContactConfig;
}

/**
 * POST /contact (design.md §1): validate, store, answer 202. A database
 * error is thrown on to the error handler, like everywhere else (a 500).
 */
export const contactRoutes: FastifyPluginCallbackTypebox<ContactOptions> = (app, { store }, done) => {
  app.post('/contact', { schema: { body: ContactBody } }, async (request, reply) => {
    const { name, email, message, referenceCode } = request.body;
    // The honeypot: a person leaves it empty. A bot gets the same 202 and
    // learns nothing; nothing is checked, stored or sent.
    if (referenceCode) return reply.code(202).send();
    await store.create({ name, email, message });
    // 202: stored, but the owner hasn't been notified yet (RFC 9110 §15.3.3).
    return reply.code(202).send();
  });
  done();
};
