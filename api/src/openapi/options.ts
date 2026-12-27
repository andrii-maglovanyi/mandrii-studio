import { createRequire } from 'node:module';
import type { SwaggerOptions } from '@fastify/swagger';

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

/** The `openapi` option of @fastify/swagger. */
export const openApiOptions: NonNullable<Extract<SwaggerOptions, { openapi?: unknown }>['openapi']> = {
  openapi: '3.1.0',
  info: { title: 'Mandrii Studio API', version, description },
};
