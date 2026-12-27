# ADR-001: Use Fastify for the API

- Status: Accepted
- Date: 2026-12-22. Recorded after the fact: Fastify was chosen before the first API change (add-posts-api, merged 2026-12-13).
- Updated 2026-12-26 (add-database): wording on contracts, response schemas, error handling and tests corrected to match the code. The decision is unchanged.
- Updated 2026-12-27: the plugin list, the scope of the response-schema test and the Fastify-type boundary brought up to date. The decision is unchanged.
- Updated 2026-12-27 (add-openapi-contract): the OpenAPI document now exists. It's generated from the route schemas into `api/openapi.yaml`, and a test keeps the committed file equal to the code. The decision is unchanged.

## Context

mandrii-studio needs an HTTP API: posts first, contact and tags later. The constraints that shape the choice:

- Solo developer. The framework should do the routine work (validation, serialization, logging, error handling), so there is less to assemble and maintain.
- Learning project. The goal is to learn HTTP itself (the request lifecycle, status codes, validation, error formats), not a framework's layers on top of it.
- Contracts. Services talk only through explicit contracts, never each other's database: OpenAPI for HTTP, and a documented message schema for queue messages. So the API's request and response shapes should come from schemas that can become an OpenAPI document. Since add-openapi-contract it is generated from them with `@fastify/swagger` into `api/openapi.yaml`.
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
2. **Response schemas control what leaves the server.** Fastify serializes with `fast-json-stringify`, which drops fields that are not in the schema, so internal fields (such as a future author ID) cannot leak. This only protects status codes that have a schema: a response without one falls back to `JSON.stringify` and sends everything. So every successful response that carries domain data needs a response schema. Since add-openapi-contract every success response is declared, no-content ones (`DELETE`'s 204, `POST /contact`'s 202) included, because the OpenAPI document is generated from them; a contract test fails when an operation declares no 2xx response. Error responses are built by the problem helpers in one fixed shape, and every route declares it as the `Problem` schema, so the serializer writes exactly its members there too. A test proves the field dropping for the posts and tags routes by adding an internal field in the store. Serialization is also faster.
3. **The lifecycle is explicit.** Every HTTP server parses, validates, handles, serializes, sends and handles errors. Fastify names each stage as a hook (`onRequest`, `preParsing`, `preValidation`, `preHandler`, `preSerialization`, `onSend`, `onResponse`, `onError`), and `setErrorHandler` decides the error response. Express has one ordered middleware chain instead. Order matters: `onError` runs before `setErrorHandler`.
4. **Plugins are encapsulated.** Each part of the API is its own plugin (`health`, `posts`, which also serves the tag routes, and `contact`), which can have its own hooks, decorators and settings, so parts don't affect each other by accident.
5. **Route tests need no listening server.** `app.inject()` runs the full pipeline (routing, validation, handlers, error handling, serialization) in process, without binding a port. Since add-database, the suite still needs PostgreSQL: tests that write empty the tables first, test files run one at a time because they share one test database, and the startup and shutdown tests start real processes on temporary ports.
6. **Structured logging is built in.** Pino writes JSON logs, and every line logged during a request carries that request's id (`requestId`, renamed from Fastify's default `reqId` in add-api-operability), so one request's lines can be found together.
7. **Good TypeScript support.** The TypeBox type provider types `request.body` and `request.params` from the same schema that validates them. Fastify is also among the fastest Node frameworks, though at this API's traffic that is a bonus, not a reason.
8. **Used in production.** Experience with it carries over to real jobs, although Express is still more common there.

## Consequences

Easier:

- One schema per route gives validation, TypeScript types and the OpenAPI document (`api/openapi.yaml`).
- Leaking internal fields takes a missing response schema instead of a forgotten manual filter. The contract test fails for a route with no success response schema, and a test catches an internal field for the posts and tags routes.
- Errors that reach the application all become one problem+json format: thrown errors through the problem handlers, expected outcomes such as 404 and 409 through the same helpers. Malformed HTTP and oversized headers are rejected by Node's HTTP parser before Fastify sees them, so they stay outside that boundary.
- Route tests run in process through `app.inject()`, with no listening server.

Harder:

- Fewer tutorials and examples than Express, and many online answers assume Express middleware.
- Plugin encapsulation has a learning curve: a decorator or hook added inside a plugin is visible to that plugin and its children, not to sibling plugins or the parent, unless the plugin is wrapped with `fastify-plugin`.
- Defaults need care: the Ajv options above, and a response schema for every successful response that carries data.
- We are tied to Fastify's hook and plugin model. Switching frameworks would mean rewriting the HTTP layer (routes, hooks, error handler) but not the business logic, as long as the stores and the domain data and rules stay free of Fastify types. Background code such as the contact notifications and cleanup takes Fastify's logger type; that is type-only and would change to the new framework's logger.

Learning Fastify is not wasted if NestJS is needed later, because NestJS can run on Fastify.

## Revisit when

- The codebase or team grows to where modules and dependency injection pay off: consider NestJS on its Fastify adapter.
- The API has to run on edge or non-Node runtimes: consider Hono.
- Fastify maintenance slows, or a major version breaks the TypeBox type provider or `@fastify/swagger`.
- OpenAPI generation from route schemas stops producing usable contracts (for example, a `@fastify/swagger` release that can't express what the routes declare).
