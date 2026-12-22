# Proposal

## Why

The Posts API already validates input (see `openspec/specs/posts` and `api-errors`), but the rules live twice: as hand-written JSON Schema and as separate TypeScript types that can drift apart. Two contract gaps remain as well. Error bodies don't say which request failed, and nothing proves that internal fields can't leak. This change makes the schemas the single source for validation and types, closes both gaps, and writes down the validation decisions so they can be explained.

## What Changes

- Route schemas are written with TypeBox. Fastify infers the handler types from them, and the hand-written body and params types are removed. Behaviour stays the same, and the existing tests must pass unchanged.
- Every problem+json body gains `instance`: the path of the request that failed, without the query string.
- Logging moves to an `onError` hook that only logs. `setErrorHandler` only decides the response. A 500 logs its real message once; 4xx errors are not logged at error level.
- Tests prove that a field the store returns but the response schema doesn't list never reaches the client.
- The design records why unknown fields are rejected rather than stripped, and why invalid input is 400 rather than 422.
- The deliberate breaks (a throw inside a handler, a body with an extra field) are run against the dev server to show what Fastify returns. They are not committed.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `api-errors`: problem bodies add `instance`; a new requirement says server errors are logged with their real message and never returned.
- `posts`: the post representation gains a scenario: fields outside the representation never appear in a response.

## Out of scope

- Generating an OpenAPI document from the schemas (`@fastify/swagger`). That's the backlog's "OpenAPI tooling" item and its own change.
- Changing any field rule, status code or the reject-unknown-fields behaviour.
- Request ids in error bodies, log shipping or log formats beyond Fastify's built-in logger.
- Auth, persistence and new endpoints.

## Impact

- `api/src/posts/routes.ts`, `api/src/health/routes.ts`, `api/src/problem.ts`, `api/src/app.ts`, their tests and `api/README.md`.
- Two new runtime dependencies (approved): `typebox` and `@fastify/type-provider-typebox`, both MIT.
- Clients see one new field, `instance`, in error bodies. That's additive and doesn't break them.
