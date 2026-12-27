import type { TSchema } from 'typebox';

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
