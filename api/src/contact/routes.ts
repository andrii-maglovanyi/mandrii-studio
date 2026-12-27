import rateLimit from '@fastify/rate-limit';
import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { type ContactConfig, turnstileTestSecrets } from '../config.js';
import { sendProblem, sendRejectedProblem } from '../problem.js';
import { notify, realResendUrl, realTelegramUrl } from './notify.js';
import { ContactBody } from './schemas.js';
import type { ContactStore } from './store.js';
import { realTurnstileUrl, verifyTurnstile } from './turnstile.js';
import { bodyErrors, errors, noBody, problem } from '../openapi/responses.js';
import { operation } from '../openapi/operations.js';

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

/** What buildApp adds: where a started notification is tracked until it settles. */
export interface ContactPluginOptions extends ContactOptions {
  track: (task: Promise<void>) => void;
}

/**
 * POST /contact (design.md §1): validate, store, answer 202. A database
 * error is thrown on to the error handler, like everywhere else (a 500).
 */
export const contactRoutes: FastifyPluginAsyncTypebox<ContactPluginOptions> = async (app, options) => {
  const { store, config, track } = options;

  // Once, at startup, so a host that forgot NODE_ENV=production shows it in
  // its first log lines (design.md §6).
  const off = [...(config.email ? [] : ['email']), ...(config.telegram ? [] : ['telegram'])];
  if (off.length > 0) app.log.info({ off }, 'contact notifications off');
  if (turnstileTestSecrets.includes(config.turnstileSecretKey)) {
    app.log.warn("the contact form has no real human check: TURNSTILE_SECRET_KEY is one of Cloudflare's test secrets");
  }
  const notifyOptions = {
    config,
    store,
    urls: { resend: options.urls?.resend ?? realResendUrl, telegram: options.urls?.telegram ?? realTelegramUrl },
    ...(options.notificationTimeoutMs === undefined ? {} : { timeoutMs: options.notificationTimeoutMs }),
    log: app.log,
  };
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

  // The largest valid body, every character escaped, is about 90 KB; a bigger
  // one gets 413 before it is parsed or validated. Fastify's default is 1 MiB.
  const bodyLimit = 128 * 1024;

  app.post('/contact', {
      bodyLimit,
      schema: {
        ...operation('sendContactMessage', 'contact', 'Send the owner a message'),
        body: ContactBody,
        response: {
          202: noBody('The message is stored. Also the answer when the honeypot field is filled.'),
          ...errors({
            ...bodyErrors,
            400: 'A field is missing, unknown or invalid, or the human check rejected the token; `errors` names each one.',
            503: 'The human check is unavailable right now. Nothing was stored; try again later.',
          }),
          429: {
            ...problem('Too many messages from this address.'),
            headers: { 'Retry-After': { type: 'string', description: 'Seconds until this address may send again.' } },
          },
        },
      },
      config: { rateLimit: limit },
    }, async (request, reply) => {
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

    const { id } = await store.create({ name, email, message });
    // Committed, so notify. Not awaited: the visitor doesn't wait for it, and
    // not in onResponse, so a visitor who disconnects can't stop it.
    track(notify(notifyOptions, { id, name, email, message }));
    // 202: stored, but the owner hasn't been notified yet (RFC 9110 §15.3.3).
    return reply.code(202).send();
  });
};
