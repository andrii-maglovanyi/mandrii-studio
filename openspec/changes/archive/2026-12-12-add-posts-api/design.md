# Design

## Context

The repo has planning files only: no `package.json`, no code. AGENTS.md fixes the stack (npm workspaces, TypeScript strict, Fastify, Vitest) and the root checks (`npm test`, `npm run lint`, `npm run typecheck`). Requirements are in `specs/posts`, `specs/api-health` and `specs/api-errors`. Local Node is 26.15 (Active LTS since 2026-10-28) with npm 11.21, selected through nvm.

## Goals / Non-Goals

**Goals:**
- The smallest workspace setup that makes the three root checks real and runnable.
- An app that tests can drive without opening a port.
- A storage boundary that a database can replace later without touching routes.

**Non-Goals:**
- Production build, Docker, process manager, deploy config.
- Logging setup beyond Fastify's built-in logger.
- Generating OpenAPI from the route schemas (backlog: OpenAPI tooling).

## Decisions

### 1. Layout and workspace scripts

```
.nvmrc                  26, so `nvm use` picks the project's Node
package.json            engines.node >=26; workspaces: ["api"]; scripts fan out with --workspaces --if-present
tsconfig.base.json      strict, NodeNext modules, ES2023 target, noUncheckedIndexedAccess
eslint.config.js        flat config, typescript-eslint recommended-type-checked
api/
  package.json          "type": "module"; scripts: dev, start, test, lint, typecheck
  tsconfig.json         extends ../tsconfig.base.json
  src/app.ts            buildApp(options) -> FastifyInstance (no listen)
  src/server.ts         reads PORT/HOST, calls buildApp().listen()
  src/problem.ts        problem+json helpers, error and not-found handlers
  src/health/routes.ts
  src/posts/routes.ts   HTTP layer: schemas, status codes, Location header
  src/posts/store.ts    PostStore interface + in-memory implementation
  src/posts/*.test.ts   tests next to the code
```

Root scripts run each workspace's script, so `links/` (Go) or `web/` can join later with their own scripts. ESLint and TypeScript config sit at the root so every TS workspace shares them.

*Alternative:* one flat package with no workspaces. Rejected: AGENTS.md already commits to workspaces, and `web/` will need its own package.

### 2. Testing through `app.inject()`

Tests call `buildApp()` and use Fastify's `inject()`, which runs the full request pipeline (routing, validation, error handlers, serialisation) in memory. Each test builds a fresh app with a fresh store, so tests don't share state and run in parallel.

*Trade-off:* `inject()` skips the real socket, so a bug in `server.ts` (port, host binding) isn't covered. That file stays a few lines long and gets one manual smoke check in the last task.

*Alternative:* supertest against a listening server. Rejected: extra dependency and slower, for no extra coverage of our code.

### 3. Validation with Fastify's built-in JSON Schema (Ajv)

Routes declare JSON Schemas for body and params; Fastify validates with Ajv before the handler runs. TypeScript types for the bodies are written by hand next to the schemas.

Fastify's Ajv defaults don't fit the spec and must be changed in `buildApp`:
- `removeAdditional: true` (default) silently drops unknown fields. Set `false` so `additionalProperties: false` rejects `status`, `id` and other extras with 400.
- `coerceTypes: "array"` (default) turns `title: 123` into `"123"`. Set `false`.
- `allErrors: false` (default) stops at the first error. Set `true` so the `errors` array lists every missing field.

The "not only whitespace" title rule uses a `pattern` (`\S`), so all field rules stay in the schema. The per-field `errors` array is built from Ajv's error list in the error handler (`instancePath` or `params.missingProperty` gives the field name).

*Alternatives:* Zod (+ `fastify-type-provider-zod`) or TypeBox give one source for schema and type. Rejected for now: each is an extra dependency, and plain JSON Schema is what OpenAPI uses, so it carries over when OpenAPI tooling arrives. Worth revisiting then; TypeBox is the likely pick because it produces JSON Schema.

### 4. Storage behind an interface

`PostStore` has `list`, `get`, `create`, `update`, `remove`, and enforces slug uniqueness (returns a "slug taken" result instead of throwing, so routes map it to 409). The in-memory implementation uses a `Map<id, Post>`; insertion order gives "oldest first" for free. Routes receive the store through `buildApp({ store })`, defaulting to a new in-memory store.

Uniqueness is checked in the store, not the route, because a database will enforce it there too (a unique index). Since slugs are lowercase by rule, comparison is exact.

*Trade-off:* the in-memory work is synchronous, but the methods return Promises anyway so a database implementation fits without changing routes.

### 5. Ids and timestamps

`id` is `crypto.randomUUID()` (built into Node, no dependency). Ids are opaque to clients: `GET /posts/not-a-uuid` is 404, not 400, so the id format can change later. Timestamps come from an injectable `now()` (default `() => new Date()`) so tests can check that `updatedAt` moves on PATCH without sleeping.

### 6. Response shapes

- `POST /posts` → 201, post body, `Location: /posts/{id}` (relative reference, allowed by RFC 9110).
- `GET /posts` → 200, `{ "items": [...] }`. An object rather than a bare array so `nextCursor` or `total` can be added later without breaking clients.
- `PATCH` → 200 with the full updated post. An empty body `{}` is 400 (`minProperties: 1`) since it's almost certainly a client bug.
- `DELETE` → 204, no body; repeat → 404. Plain delete, no soft delete.
- Response schemas are declared too, so Fastify serialises with `fast-json-stringify` and can't leak fields that aren't in the schema.

### 7. Errors

One `setErrorHandler` and one `setNotFoundHandler` produce every error body: `type: "about:blank"`, `title` (the HTTP reason phrase), `status`, `detail`, plus `errors` for validation. Fastify's own errors (malformed JSON, wrong content type, body too large) pass through the same handler and keep their status code. Anything without a 4xx status becomes 500 with a generic `detail`; the real error goes to the log only.

Fastify returns 404 (not 405) for a known path with an unsupported method; the spec accepts that, which saves a custom 405 handler.

`type: "about:blank"` is the RFC 9457 default meaning "nothing beyond the status code". Specific type URIs (e.g. `https://mandrii.com/problems/slug-taken`) can be added when a client needs to tell 409 causes apart.

### 8. Dependencies (need approval before install)

| Package | Kind | Why |
|---|---|---|
| `fastify` 5 | runtime | API framework (AGENTS.md stack) |
| `typescript` | dev | type checking |
| `vitest` | dev | tests (AGENTS.md stack) |
| `eslint`, `typescript-eslint`, `@eslint/js` | dev | `npm run lint` |
| `@types/node` | dev | Node types |
| `tsx` | dev | runs `src/server.ts` in dev without a build step |

Not added: supertest, Zod/TypeBox, `@fastify/sensible`, nodemon (tsx has `watch`). Exact versions are pinned by the lockfile at install. TypeScript is pinned to `~6.0` (6.0.3 today): TypeScript 7 is out, but `typescript-eslint` 8.75 requires `typescript <6.1`. Move to 7 when `typescript-eslint` supports it. Vitest 5 and the other packages support Node 26.

`npm start` runs `tsx src/server.ts` as well. A compiled build is left for the deploy change.

`engines.node` is set to `>=26`, the Active LTS line, matching local development. Node 24 (maintenance LTS) would probably work, but nothing would test it.

## Risks / Trade-offs

- [No auth on write endpoints] → Not deployed in this change; the proposal makes auth a precondition for exposing the API.
- [Data lost on restart] → Intended; the store interface keeps the database swap contained to one file plus wiring.
- [Hand-written types can drift from JSON Schemas] → Tests assert on the HTTP contract, so drift that matters shows up as a failing test; revisit with TypeBox when OpenAPI tooling lands.
- [Ajv default changes are easy to forget when adding routes] → Set once in `buildApp`, and covered by the "unknown field" and "several missing fields" tests.
- [The production host must run Node 26] → It's the Active LTS line, so hosts and images offer it; the deploy change sets it.
