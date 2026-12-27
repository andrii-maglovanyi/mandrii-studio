import { createRequire } from 'node:module';
import type { FastifyDynamicSwaggerOptions } from '@fastify/swagger';
import { withComponentRefs } from './components.js';

// One place sets the version: api/package.json (design.md §2).
const { version } = createRequire(import.meta.url)('../../package.json') as { version: string };

const description = [
  'The Mandrii Studio API: published posts and tags, the owner studio, and the contact form.',
  '',
  'Every response carries an `X-Request-Id` header. A request that sends one gets the same value back; otherwise the API makes one up.',
  '',
  'Every error is `application/problem+json` (RFC 9457) with `type`, `title`, `status`, `detail`, `instance` and `requestId`, plus `errors` for invalid input. Errors raised before a route is found (a malformed URL, a URL parameter over the length limit, an unknown route) use the same shape.',
  '',
  'Routes under `/studio` are intended for owner use and currently unauthenticated.',
].join('\n');

/** @fastify/swagger's options (design.md §2 and §6). */
export const swaggerOptions: FastifyDynamicSwaggerOptions = {
  openapi: {
    openapi: '3.1.0',
    info: { title: 'Mandrii Studio API', version, description },
  },
  // Component keys are the names given in components.ts; without this the
  // generator would call them def-0, def-1, ...
  refResolver: {
    buildLocalReference: (json, _baseUri, _fragment, index) => (typeof json.$id === 'string' ? json.$id : `def-${String(index)}`),
  },
  // Named schemas in a route's body and responses become references.
  // Params and querystring stay expanded: OpenAPI lists them as parameters.
  transform: ({ schema, url }) => {
    const { body, response } = schema as { body?: unknown; response?: unknown };
    return {
      schema: {
        ...schema,
        ...(body === undefined ? {} : { body: withComponentRefs(body) }),
        ...(response === undefined ? {} : { response: withComponentRefs(response) }),
      },
      url,
    };
  },
};
