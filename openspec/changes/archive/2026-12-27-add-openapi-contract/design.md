# Design

## Context

See proposal.md for why. The current state that shapes the approach:

- Every route already has TypeBox schemas for its params, querystring, body and success response (`api/src/posts/schemas.ts`, `api/src/contact/schemas.ts`, `api/src/health/routes.ts`). TypeBox output is plain JSON Schema; its `~kind` marker is non-enumerable, so it doesn't leak into copies or JSON.
- Error bodies are built in one place, `sendProblem` in `api/src/problem.ts`, and no route declares a schema for them. The DELETE routes and `POST /contact` declare no response schema at all.
- `buildApp` (`api/src/app.ts`) registers the route plugins, and `POST /contact` only when `contact` options are given. The production wiring (`server-app.ts`) always gives them.
- Ajv runs with `coerceTypes: false`, so `limit` is a string on the wire and its schema is a string with a pattern.
- ADR-001 already says the API's schemas should become the OpenAPI document.

A throwaway spike in explore (outside the repo) registered `@fastify/swagger` 9.10.0 in front of the current route plugins. Unchanged, the document is valid OpenAPI 3.1 but lists 200 for the 204 and 202 routes, has no error responses, no names (`components.schemas` empty), no `operationId`s or descriptions, and plain strings for timestamps. A second spike tried each fix below against the repo's real `registerProblemHandlers`; the results are quoted where they matter.

## Goals / Non-Goals

**Goals:**
- One source: the route schemas decide validation, serialization, handler types and the document.
- The document can't silently drift: `npm test` regenerates it and compares.

**Non-Goals:**
- Making the document nicer than the wire. It describes what the API accepts and sends today, `limit` as a string included.
- Checking at test time that every status a route sends is listed (backlog).

## Decisions

### 1. Generate the document from the routes with `@fastify/swagger`

`@fastify/swagger` collects every route through Fastify's `onRoute` hook and turns its schemas into an OpenAPI document (`app.swagger()`, or `app.swagger({ yaml: true })`). It's Fastify's own plugin, maintained with Fastify, and it's the path ADR-001 names.

- Over a hand-written `openapi.yaml`: a second copy of every schema, kept equal by hand. The comparison test (§8) would still be needed, and it would then fail on every schema change until someone retypes it.
- Over our own generator on `onRoute`: the same result with more code to maintain (paths, parameters, `$ref`s, YAML).

It's registered in `buildApp`, before the route plugins, in production too. A plugin added after the routes never sees them, and registering it only in tests would need a test-only hook in `buildApp`. Registered always, the test documents exactly the app production runs. Its cost is collecting route schemas at startup. It serves nothing by itself: no route exists until `@fastify/swagger-ui` or a handler is added, and the spec forbids both. So it's a runtime dependency.

### 2. OpenAPI 3.1, written to `api/openapi.yaml`

- 3.1, not 3.0: nullable fields compile to `anyOf: [{ type: string }, { type: 'null' }]`, which 3.0 doesn't allow. 3.1's schemas are JSON Schema 2020-12, which TypeBox targets. 3.2 (released 2025) is supported by the generator, but client tooling such as `openapi-typescript` 7 reads 3.0 and 3.1.
- YAML, because the plan names `openapi.yaml` and a YAML diff reads well in a pull request. The generator writes it through the `yaml` package it already depends on.
- In `api/`, because the contract belongs to the service that serves it. links/ and publisher/ will keep their own next to their code. `web/` will read `../api/openapi.yaml` at build time (decided in the web change).
- `info.title` is `Mandrii Studio API`; `info.version` is read from `api/package.json` (`0.0.0` today, so one place sets both). `info.description` covers what applies to every operation: `X-Request-Id` (sent back on every response, and taken from the request when given), problem+json errors, and that `/studio` routes are intended for owner use and currently unauthenticated. No `servers`: the default `/` fits any host.

### 3. A builder module and a write script

`api/src/openapi/document.ts` exports `buildOpenApiDocument(): Promise<string>`. It calls `buildApp` with stores that throw if called and contact options with the always-pass Turnstile test secret and no notifications, waits for `ready()`, takes `app.swagger({ yaml: true })`, and closes the app. Nothing runs a handler, so no database is needed.

`api/src/openapi/write.ts` writes that string to `api/openapi.yaml`; `npm run openapi -w api` runs it with `tsx`. The output depends only on the code and the registration order, so two runs give the same bytes.

### 4. Response descriptions with the content form

A success response becomes `{ description, content: { 'application/json': { schema } } }` instead of a bare schema. A probe confirmed that the TypeBox type provider still type-checks the handler's reply in this form (`{ id: 1 }` against a string `id` fails `tsc` in both forms).

Bodyless successes are declared as `{ description, type: 'null' }`. In the spike, a 204 declared that way was sent with no body, and the document listed `204` with no `content`. Response headers (`Location` on 201, `Retry-After` on 429) go in the response object's `headers`, which the generator copies and Fastify doesn't use for serialization.

### 5. One `Problem` schema, declared on every route

`api/src/problem.ts` gains TypeBox `Problem` and `FieldError` schemas matching the `Problem` interface, listed and registered like the other components (§6), plus a helper that builds a route's error responses from a map of status to description, each `application/problem+json` with `Problem`, and always adds `default`.

Declared on the routes, not added to the document only (through the generator's `transform`): then the same schema describes and serializes the body, and there's one source. The cost is that problem bodies now go through the serializer. In the spike:

| Request | Body |
|---|---|
| Route-decided 404 (`sendRejectedProblem`) | Same as today |
| Validation 400 with `errors` | Same as today |
| Thrown error (500, through `default`) | Same as today |
| A status the route doesn't list (409, through `default`) | Same as today |
| A problem missing `requestId` | 500 problem, because the serializer throws on a missing required member |

The last row is stricter than today and only reachable by a bug; `sendProblem` always builds every member.

Which 4xx each route lists explicitly: what the route itself decides (404, 409, a route-built 400) and what a client sending the documented request can get (400 for invalid input, 413 and 415 on routes with a body, 429 on `POST /contact`). `POST /contact` also lists 503, because a client should retry it. Everything else (500, the 503 while shutting down, 415 on a bodyless route) is `default`. Errors raised before routing (malformed URL, 414, unknown route) have no operation to belong to; `info.description` mentions them.

### 6. Named components by object identity

The components, and the TypeBox schemas they come from:

| Component | Schema today | Used by |
|---|---|---|
| `Post` | `PostResponse` | owner post responses, `PostList` |
| `PostList` | `PostListResponse` | `GET /studio/posts` |
| `PostSummary` | `PublishedPostSummaryResponse` | `PostPage` |
| `PostPage` | `PublishedPostPageResponse` | both public lists |
| `PublicPost` | `PublicPostResponse` | `GET /posts/{slug}` |
| `Tag` | `TagRefResponse`, and the inline tag object in `PostResponse` (one schema after this change) | `Post`, `PostSummary`, `PublicPost` |
| `TagList` | `TagListResponse` | `GET /tags` (its item, with `postCount`, has one use and stays inline) |
| `NewPost` | `NewPostBody` | `POST /studio/posts` |
| `PostChanges` | `PostChangesBody` (derived from `NewPostBody` with `Type.Partial`: a separate object, so it gets its own name) | `PATCH /studio/posts/{id}` |
| `TagsUpdate` | `TagsBody` | `PUT /studio/posts/{id}/tags` |
| `ContactMessage` | `ContactBody` | `POST /contact` |
| `Health` | `HealthResponse` | `GET /health` |
| `Problem` | new (§5) | every error response |
| `FieldError` | new (§5) | `Problem.errors` |

The TypeBox objects get no `$id`. A new module, `api/src/openapi/components.ts`, holds one list of `[name, schema]` pairs, and the schema object itself is the key: a `Map` from object to name. Routes keep passing the TypeBox objects, so handler types stay exact. Three pieces turn those objects into named components:

1. **Registered copies.** `buildApp` adds each listed schema with `app.addSchema` as a copy: `$id` set to its name, and every nested object that is itself in the list replaced by `{ $ref: '<name>#' }`. The generator builds `components.schemas` from these copies. One function derives each copy from its object, so the two can't differ.
2. **`refResolver.buildLocalReference`** returns the copy's `$id` as the component key. Without it the generator names components `def-0`, `def-1`, ... ([Managing your $refs](https://github.com/fastify/fastify-swagger/tree/v9.10.0#managing-your-refs)).
3. **A `transform`** walks each route's `body` and `response` and replaces every object found in the map, by identity, with `{ $ref: '<name>#' }`. Fastify passes the route's own schema objects to the generator without cloning them, so identity holds, and `Type.Array`, `Type.Optional` and object spread into `Type.Object` keep the inner objects as they are. `params` and `querystring` aren't swapped: OpenAPI needs them expanded into parameters, which is normal generator output.

Routes are still validated and serialized from their own inline objects, which carry no `$id`. So no `$id` ever has two contents, and a schema may appear any number of times in one route. In the review spikes, `PostList` -> `Post` -> `Tag`, `PostPage` -> `PostSummary` -> `Tag`, `Problem` -> `FieldError`, a body used on two routes, and a response holding `Post` twice all validated, dropped extra fields at every level, and came out as `$ref`s to the right components.

Why not put `$id` on the TypeBox objects themselves (this design's previous version): Fastify then holds two different schemas under one `$id`, the inline one and the reference copy. It works only because of two internal shortcuts: `@fastify/ajv-compiler` returns the already-compiled registered schema for a known `$id` and never compiles the route's object (`lib/validator-compiler.js`), while the serializer prefers the route's object and drops the registered one (`@fastify/fast-json-stringify-compiler/standalone.js`). Request validation and response serialization would then use different objects. And a named schema used twice in one route, or nested under a root without an `$id`, makes `app.ready()` throw `reference "Tag" resolves to more than one schema` (Ajv's `checkAmbiguosRef`).

The trade-off: a schema copied by spread (`{ ...PostResponse }`) is a new object, so it silently stops being named and is inlined. The exact component-key test and the nested-reference tests catch that.

Tests check the exact list of component keys (no `def-*`), every nested reference in the spec's "Nested reuse" scenario, and that parameters stay expanded.

- Over `Type.Ref('Post')` in the routes: the generator names it directly, but `Static` of a ref doesn't type-check the reply (a probe accepted `{ id: 1 }`), so handlers would lose their type check.
- Over a vendor marker such as `x-component` that survives into the document: Ajv's strict mode rejects unknown keywords (spike: "strict mode: unknown keyword").
- Over structural matching (replace any nested object equal to a component): two equal shapes with different meanings would be merged silently.

### 7. Operation names and tags

| Operation | `operationId` | Tag |
|---|---|---|
| `GET /health` | `getHealth` | `health` |
| `GET /posts` | `listPosts` | `public` |
| `GET /posts/{slug}` | `getPost` | `public` |
| `GET /tags` | `listTags` | `public` |
| `GET /tags/{slug}/posts` | `listPostsWithTag` | `public` |
| `GET /studio/posts` | `listStudioPosts` | `studio` |
| `POST /studio/posts` | `createPost` | `studio` |
| `GET /studio/posts/{id}` | `getStudioPost` | `studio` |
| `PATCH /studio/posts/{id}` | `updatePost` | `studio` |
| `DELETE /studio/posts/{id}` | `deletePost` | `studio` |
| `PUT /studio/posts/{id}/publication` | `publishPost` | `studio` |
| `DELETE /studio/posts/{id}/publication` | `unpublishPost` | `studio` |
| `PUT /studio/posts/{id}/tags` | `setPostTags` | `studio` |
| `POST /contact` | `sendContactMessage` | `contact` |

Client generators name functions after `operationId`, so these are part of the contract: renaming one later breaks generated clients.

### 8. The checks, in one test file

`api/src/openapi/contract.test.ts` builds the document once and checks:

1. **Drift:** it equals the bytes of `api/openapi.yaml`. The failure message says to run `npm run openapi -w api`. This is how CI proves the contract matches the code, and it needs no workflow change.
2. **Validity:** `@seriousme/openapi-schema-validator` validates it against the OpenAPI 3.1 schema and resolves its `$ref`s.
3. **Completeness (guard):** for each operation, a unique `operationId`, exactly one of the four tags, a `summary`, a description on every response other than the generator's `Default Response`, at least one 2xx, a `default` problem+json response, the owner note on `studio` operations ("intended for owner use; currently unauthenticated"), and no `security` on any operation. Separately, the document has no `components.securitySchemes`. It names the route that fails. This replaces the backlog's "Response-schema guard" item.

Plus targeted tests for the spec's scenarios (204/202 with no content, the per-route error codes, `Location` and `Retry-After`, components, `date-time`), and route tests that problem bodies are unchanged.

The same check runs on the committed file from the command line with `npm run openapi:validate -w api`, a script that calls the package's `validate-api` binary. Not `npx validate-api`: an unrelated npm package has that name, and `npx` could fetch it.

Validator choice: `@seriousme/openapi-schema-validator` (MIT) is a small library by the author of fastify-openapi-glue; of its dependencies only `ajv-draft-04` isn't already in the lockfile. Alternatives: `@apidevtools/swagger-parser` (similar, more dependencies), Redocly CLI (also lints, but sends usage data by default and is far larger), or no validity check (trusting the generator).

### 9. Timestamps get `format: date-time`

`publishedAt`, `createdAt` and `updatedAt` in response schemas gain `format: 'date-time'`. The serializer writes strings as given (spike: an ISO string came back unchanged), and no request schema has a timestamp, so validation is unaffected.

## Risks / Trade-offs

- [A `@fastify/swagger` update changes the output, so its Dependabot pull request fails the drift test] → Intended: the diff shows exactly what changed in the contract. Regenerate on that branch and review the YAML diff.
- [Problem bodies are now serialized by schema, so a new problem member must be added to `Problem` or it's dropped] → The `Problem` schema sits next to the `Problem` interface in `problem.ts`, and the existing body tests fail if a member goes missing.
- [The `transform` misses a schema, so it's inlined instead of named] → The component tests (spec "Shared bodies are named components") check the named references.
- [The document builder's stub options differ from production wiring] → It calls the same `buildApp`; only stores and contact config are stubs, and they don't change which routes or schemas exist.
- [`limit` reads as a string in the document and in generated types] → It's the wire truth with type coercion off. Its description says 1 to 100; the web client passes a string.
- [`info.version` stays `0.0.0`] → Versioning policy is out of scope; the field exists for when it's decided.

## Migration Plan

None. No route behaviour changes and nothing calls the API yet. Rollback is reverting the change.
