import swagger from '@fastify/swagger';
import Fastify, { type FastifyInstance, type FastifyServerOptions, LogController } from 'fastify';
import { createPendingSet } from './contact/notify.js';
import type { AuthOptions } from './auth/options.js';
import { authRoutes } from './auth/routes.js';
import { requireSession, sessionCheck } from './auth/session-check.js';
import { type ContactOptions, contactRoutes } from './contact/routes.js';
import { healthRoutes } from './health/routes.js';
import { hostCheck } from './host-check.js';
import { componentSchemas } from './openapi/components.js';
import { swaggerOptions } from './openapi/options.js';
import { publicPostRoutes } from './posts/public-routes.js';
import { studioPostRoutes } from './posts/studio-routes.js';
import type { PostStore } from './posts/store.js';
import { frameworkErrorHandler, registerProblemHandlers, sendProblem } from './problem.js';
import { applyRequestId, genReqId } from './request-id.js';

export interface BuildAppOptions {
  logger?: FastifyServerOptions['logger'];
  store: PostStore;
  /** Owner login (add-owner-login design.md §3). Required, so no app can be built without deciding it. */
  auth: AuthOptions;
  /** POST /contact is registered only when given. */
  contact?: ContactOptions;
  /** Answer only local Host names (add-owner-login design.md §13). Off unless set; createServerApp sets it in every mode. */
  hostCheck?: boolean;
}

/** The app, plus a way to wait for notifications still being sent. */
export type App = FastifyInstance & {
  /** Resolves once every notification started so far has finished or timed out. */
  drainNotifications: () => Promise<void>;
};

export function buildApp(options: BuildAppOptions): App {
  // The test bypass must never reach production, even through a wiring mistake.
  if (options.auth.authenticateRequest && process.env.NODE_ENV === 'production') {
    throw new Error('authenticateRequest is for tests only; production uses the session check.');
  }
  const app = Fastify({
    logger: options.logger ?? false,
    return503OnClosing: false,
    genReqId,
    // Same name as the error-body member, so one search finds both.
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    frameworkErrors: frameworkErrorHandler,
    ajv: {
      customOptions: {
        // Fastify's defaults would silently drop unknown fields, coerce types
        // (123 -> "123") and stop at the first error. See design.md §3.
        removeAdditional: false,
        coerceTypes: false,
        allErrors: true,
      },
    },
  });

  // Some clients send `Content-Type: application/json` on every request,
  // including a bodyless DELETE. Treat an empty body as no body; routes that
  // need one still reject it through their schema. Everything else goes to
  // Fastify's own parser, which guards against prototype poisoning.
  const parseJson = app.getDefaultJsonParser('error', 'error');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    // parseAs 'string' always gives a string; the overload types it loosely.
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (text === '') {
      done(null, undefined);
      return;
    }
    // Fastify's default parser is callback-style; its type also allows a Promise.
    void parseJson(request, text, done);
  });

  // First hook, so every later hook and handler already has the header set.
  app.addHook('onRequest', (request, reply, done) => {
    applyRequestId(request, reply);
    done();
  });
  // Before every route, so a rebound request reaches no handler.
  if (options.hostCheck) app.addHook('onRequest', hostCheck);

  // During close(), requests already running finish, but a new one arriving
  // on a still-open connection gets a 503 problem. Fastify itself adds
  // `Connection: close` to every response while closing.
  // Fastify's own 503 (return503OnClosing) isn't problem+json, so it's off.
  let closing = false;
  app.addHook('preClose', (done) => {
    closing = true;
    done();
  });
  app.addHook('onRequest', (_request, reply, done) => {
    if (!closing) {
      done();
      return;
    }
    void sendProblem(reply, 503, 'The server is shutting down.');
  });
  // close() only closes connections that are idle when it's called. One
  // that was busy answers with keep-alive and then sits idle until the
  // keep-alive timeout, so close() would wait that long. While closing,
  // close idle connections again after every response (as Go's
  // Server.Shutdown does). A busy connection with another request queued
  // isn't idle, so that request still gets the 503 above.
  app.addHook('onResponse', (_request, _reply, done) => {
    if (closing) setImmediate(() => app.server.closeIdleConnections());
    done();
  });

  registerProblemHandlers(app);
  // Before the routes: it collects them as they are added (design.md §1).
  // It serves nothing; `npm run openapi` writes the document to a file.
  void app.register(swagger, swaggerOptions);
  // Only the document uses these; routes validate with their own objects.
  for (const schema of componentSchemas()) app.addSchema(schema);
  void app.register(healthRoutes);
  void app.register(publicPostRoutes, { store: options.store });
  // The owner's routes, each behind the session check (add-owner-login design.md §3).
  // The hook lives in this plugin, so encapsulation keeps it to /studio.
  const authenticate = options.auth.authenticateRequest ?? sessionCheck(options.auth.store);
  void app.register(
    async (studio) => {
      studio.addHook('onRequest', requireSession(authenticate));
      await studio.register(studioPostRoutes, { store: options.store });
    },
    { prefix: '/studio' },
  );
  void app.register(authRoutes, { prefix: '/auth', ...options.auth, authenticate });
  const notifications = createPendingSet();
  if (options.contact) void app.register(contactRoutes, { ...options.contact, track: notifications.add });

  return Object.assign(app, { drainNotifications: notifications.drain });
}
