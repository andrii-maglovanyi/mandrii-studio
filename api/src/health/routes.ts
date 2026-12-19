import { type FastifyPluginCallbackTypebox, Type } from '@fastify/type-provider-typebox';

// No `const` on status: the serializer would write it regardless of the handler.
const HealthResponse = Type.Object({ status: Type.String() }, { additionalProperties: false });

export const healthRoutes: FastifyPluginCallbackTypebox = (app, _options, done) => {
  app.get('/health', { schema: { response: { 200: HealthResponse } } }, () => ({ status: 'ok' }));
  done();
};
