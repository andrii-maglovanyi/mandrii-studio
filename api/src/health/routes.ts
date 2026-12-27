import type { FastifyPluginCallbackTypebox } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { errors, json } from '../openapi/responses.js';

// No `const` on status: the serializer would write it regardless of the handler.
export const HealthResponse = Type.Object({ status: Type.String() }, { additionalProperties: false });

export const healthRoutes: FastifyPluginCallbackTypebox = (app, _options, done) => {
  app.get('/health', { schema: { response: { 200: json('The process is up.', HealthResponse), ...errors() } } }, () => ({ status: 'ok' }));
  done();
};
