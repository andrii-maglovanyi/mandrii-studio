# ADR-001: Use Fastify for the API

- Status: Accepted
- Date: 2026-12-22. Recorded after the fact: Fastify was chosen before the first API change (add-posts-api, merged 2026-12-13).

## Context

mandrii-studio needs an HTTP API: posts first, contact and tags later. The constraints that shape the choice:

- Solo developer. The framework should do the routine work (validation, serialization, logging, error handling), so there is less to assemble and maintain.
- Learning project. The goal is to learn HTTP itself (the request lifecycle, status codes, validation, error formats), not a framework's layers on top of it.
- Contracts. Services talk only through OpenAPI contracts, so request and response shapes should come from schemas that can become an OpenAPI document.
- Strict input and safe output. Bad input is rejected with a clear error, and internal fields never reach a client.
- TypeScript strict, Node 26, Vitest. Tests should be fast and not need a running server.

## Options considered

- **Fastify 5**: schema validation and serialization, named lifecycle hooks, encapsulated plugins, Pino logging and `inject()` built in.
- **Express 5**: the best-known option; does little out of the box, so validation, schemas and structured logging come from separate libraries.
- **NestJS**: a full framework with modules, decorators and dependency injection that suits big teams; it hides HTTP behind its own layers and runs on Express or Fastify underneath.
- **Hono**: small, built on web-standard `Request`/`Response` and runs on many runtimes (Node, Bun, edge); validation and OpenAPI come from add-on middleware.

## Decision

We use Fastify. We chose it over Express because validation, response serialization, structured logging and in-process testing are built in instead of assembled from libraries, and over NestJS because it keeps HTTP visible, which is what this project is meant to teach. We accept that it is less common than Express and that its plugin and hook model takes time to learn.

What this gives us:

1. **Validation is built in.** Each route declares a JSON Schema (written with TypeBox since add-post-validation). Fastify validates it with Ajv before the handler runs and rejects bad input with 400. Two caveats. Fastify's Ajv defaults are lenient: they strip unknown fields, coerce types (`123` becomes `"123"`) and stop at the first error, so `buildApp` turns all three off. And the problem+json body comes from our own `setErrorHandler`, not from Fastify.
2. **Response schemas control what leaves the server.** Fastify serializes with `fast-json-stringify`, which drops fields that are not in the schema, so internal fields (such as a future author ID) cannot leak. This only protects status codes that have a schema: a response without one falls back to `JSON.stringify` and sends everything, so every route needs one. A test proves it for the posts routes by adding an internal field in the store; nothing yet enforces it for new routes (see the backlog). Serialization is also faster.
3. **The lifecycle is explicit.** Every HTTP server parses, validates, handles, serializes, sends and handles errors. Fastify names each stage as a hook (`onRequest`, `preParsing`, `preValidation`, `preHandler`, `preSerialization`, `onSend`, `onResponse`, `onError`), and `setErrorHandler` decides the error response. Express has one ordered middleware chain instead. Order matters: `onError` runs before `setErrorHandler`.
4. **Plugins are encapsulated.** Each part of the API is its own plugin (`health` and `posts` today, contact and tags later) with its own hooks, decorators and settings, so parts don't affect each other by accident.
5. **Tests need no port.** `app.inject()` runs the full pipeline (routing, validation, handlers, error handling, serialization) in memory, so tests are fast, run in parallel and never leave a server running.
6. **Structured logging is built in.** Pino writes JSON logs, and every line logged during a request carries that request's id (`requestId`, renamed from Fastify's default `reqId` in add-api-operability), so one request's lines can be found together.
7. **Good TypeScript support.** The TypeBox type provider types `request.body` and `request.params` from the same schema that validates them. Fastify is also among the fastest Node frameworks, though at this API's traffic that is a bonus, not a reason.
8. **Used in production.** Experience with it carries over to real jobs, although Express is still more common there.

## Consequences

Easier:

- One schema per route gives validation, TypeScript types and, later, the OpenAPI document.
- Leaking internal fields takes a missing response schema, which tests catch, instead of a forgotten manual filter.
- Every error goes through one error handler, so clients get one error format.
- Tests run in process with no ports or cleanup.

Harder:

- Fewer tutorials and examples than Express, and many online answers assume Express middleware.
- Plugin encapsulation has a learning curve: a decorator or hook added inside a plugin is visible to that plugin and its children, not to sibling plugins or the parent, unless the plugin is wrapped with `fastify-plugin`.
- Defaults need care: the Ajv options above, and a response schema for every status code a route sends.
- We are tied to Fastify's hook and plugin model. Switching frameworks would mean rewriting the HTTP layer (routes, hooks, error handler) but not the business logic, as long as the store and domain code stay free of Fastify types.

Learning Fastify is not wasted if NestJS is needed later, because NestJS can run on Fastify.

## Revisit when

- The codebase or team grows to where modules and dependency injection pay off: consider NestJS on its Fastify adapter.
- The API has to run on edge or non-Node runtimes: consider Hono.
- Fastify maintenance slows, or a major version breaks the TypeBox type provider or `@fastify/swagger`.
- OpenAPI generation from route schemas, when it is added, does not produce usable contracts.
