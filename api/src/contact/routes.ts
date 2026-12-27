import rateLimit from '@fastify/rate-limit';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import type { ContactConfig } from '../config.js';
import { sendProblem, sendRejectedProblem } from '../problem.js';
import { ContactBody } from './schemas.js';
import type { ContactStore } from './store.js';
import { realTurnstileUrl, verifyTurnstile } from './turnstile.js';

/** What `buildApp` needs for POST /contact. */
export interface ServiceUrls {
  turnstile: string;
  resend: string;
  telegram: string;
}

export interface ContactOptions {
  store: ContactStore;
  config: ContactConfig;
  /** Base URLs of the outside services; the real ones by default. Only tests change them. */
  urls?: Partial<ServiceUrls>;
  /** How long a siteverify call may take; 5 s by default. */
  turnstileTimeoutMs?: number;
  /** How long each notification call may take; 5 s by default. */
  notificationTimeoutMs?: number;
  /** Requests per client address and window; 5 per 15 minutes by default. */
  rateLimit?: { max?: number; timeWindowMs?: number };
}

/**
 * POST /contact (design.md §1): validate, store, answer 202. A database
 * error is thrown on to the error handler, like everywhere else (a 500).
 */
export const contactRoutes: FastifyPluginAsyncTypebox<ContactOptions> = async (app, options) => {
  const { store, config } = options;
  const turnstile = {
    url: options.urls?.turnstile ?? realTurnstileUrl,
    secret: config.turnstileSecretKey,
    ...(options.turnstileTimeoutMs === undefined ? {} : { timeoutMs: options.turnstileTimeoutMs }),
  };

  // design.md §8. Inside this plugin and `global: false`, so only routes that
  // ask for it are limited. The memory store is per process: fine on one
  // server. Its 429 error goes through our error handler as problem+json;
  // the plugin has already set Retry-After on the reply.
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_request, context) =>
      Object.assign(new Error('Rate limit exceeded'), { statusCode: context.statusCode, code: 'CONTACT_RATE_LIMITED' }),
  });
  const limit = {
    max: options.rateLimit?.max ?? 5,
    timeWindow: options.rateLimit?.timeWindowMs ?? 15 * 60 * 1000,
  };

  app.post('/contact', { schema: { body: ContactBody }, config: { rateLimit: limit } }, async (request, reply) => {
    const { name, email, message, referenceCode, turnstileToken } = request.body;
    // The honeypot: a person leaves it empty. A bot gets the same 202 and
    // learns nothing; nothing is checked, stored or sent.
    if (referenceCode) return reply.code(202).send();

    // Fails closed: if the check can't be done, nothing is stored (design.md §3).
    const check = await verifyTurnstile(turnstile, turnstileToken, request.ip);
    if (check.result === 'rejected') {
      return sendRejectedProblem(reply, 400, 'The human check failed.', [
        { field: 'turnstileToken', message: 'was not accepted; it may have expired or been used already' },
      ]);
    }
    if (check.result === 'unavailable') {
      if (check.errorCodes) {
        // A wrong secret or a malformed request: our configuration, so an error.
        request.log.error({ service: 'turnstile', outcome: check.outcome, errorCodes: check.errorCodes }, 'human check unavailable');
      } else {
        request.log.warn({ service: 'turnstile', outcome: check.outcome }, 'human check unavailable');
      }
      return sendProblem(reply, 503, 'The human check is unavailable right now. Please try again later.');
    }

    await store.create({ name, email, message });
    // 202: stored, but the owner hasn't been notified yet (RFC 9110 §15.3.3).
    return reply.code(202).send();
  });
};
