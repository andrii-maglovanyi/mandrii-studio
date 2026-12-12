import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { healthRoutes } from './health/routes.js';
import { postRoutes } from './posts/routes.js';
import { createInMemoryPostStore, type PostStore } from './posts/store.js';
import { frameworkErrorHandler, registerProblemHandlers } from './problem.js';

export interface BuildAppOptions {
  logger?: FastifyServerOptions['logger'];
  store?: PostStore;
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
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

  registerProblemHandlers(app);
  void app.register(healthRoutes);
  void app.register(postRoutes, { store: options.store ?? createInMemoryPostStore() });

  return app;
}
