import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { healthRoutes } from './health/routes.js';
import { registerProblemHandlers } from './problem.js';

export interface BuildAppOptions {
  logger?: FastifyServerOptions['logger'];
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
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

  return app;
}
