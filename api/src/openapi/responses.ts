import type { TSchema } from 'typebox';
import { ProblemResponse } from '../problem.js';

// Route response helpers in OpenAPI's shape (design.md §4). Fastify reads the
// `content` form for serialization and the TypeBox provider still types the
// reply from it; @fastify/swagger copies `description` and `headers`.

/** A JSON body. */
export function json<S extends TSchema>(description: string, schema: S) {
  return { description, content: { 'application/json': { schema } } };
}

/**
 * A success with no body (204, or 202 here). `type: 'null'` makes the
 * generator document it with no content. Typed as a plain string, so the
 * reply type stays loose and the handler sends nothing with `send()`: a
 * literal `'null'` would make the provider demand `send(null)`, which writes
 * a `null` body.
 */
export function noBody(description: string): { description: string; type: string } {
  return { description, type: 'null' };
}

/** What 400, 413 and 415 mean on every route that takes a JSON body. */
export const bodyErrors = {
  400: 'The body is invalid; `errors` names each invalid field. A `text/plain` body also gets 400, because it is read as a string.',
  413: 'The body is larger than the route accepts.',
  415: 'The body has a media type the API does not read (it expects `application/json`).',
} as const;

/** One problem+json response. */
export function problem(description: string) {
  return { description, content: { 'application/problem+json': { schema: ProblemResponse } } };
}

/** The 401 every owner route documents: no session, or one that has ended. */
export const unauthorized = {
  ...problem('No valid session: the request has no bearer token, or its session has ended. Sign in again.'),
  headers: {
    'WWW-Authenticate': {
      type: 'string',
      description: '`Bearer`, or `Bearer error="invalid_token"` when the token was well formed but its session has ended.',
    },
  },
};

/** An owner route's error responses: `errors()` plus the 401 of a missing or ended session. */
export function ownerErrors(statuses: Record<number, string> = {}) {
  return { ...errors(statuses), 401: unauthorized };
}

/**
 * A route's error responses (design.md §5): the given statuses, each with
 * what it means on that route, plus `default` for every other error.
 */
export function errors(statuses: Record<number, string> = {}) {
  const listed = Object.fromEntries(Object.entries(statuses).map(([status, text]) => [status, problem(text)]));
  return { ...listed, default: problem('Any other error, such as 500 when the server fails.') };
}
