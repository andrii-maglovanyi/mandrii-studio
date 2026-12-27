# Proposal

## Why

Services talk only through OpenAPI contracts, and the web post list (28 Jan), the studio editor (30 Jan) and the contact page all need one to build against. The API has no such document yet. The route schemas already describe most request and success shapes (the two DELETE routes and `POST /contact` declare no success response), but nothing turns them into a contract, and nothing describes the errors a client must handle.

## What Changes

- New `api/openapi.yaml`: an OpenAPI 3.1 document describing every API route, generated from the routes' own schemas by `npm run openapi -w api` and committed.
- `@fastify/swagger` is registered in the app before the routes. It builds the document; no route serves it.
- Every route's schema gains what a contract needs: an `operationId`, a tag (`public`, `studio`, `contact` or `health`), a summary, a description for each response, and the real success status (204 for the two DELETE routes and 202 for `POST /contact`, which the generator otherwise lists as 200).
- Every route declares its error responses as `application/problem+json` with one shared `Problem` schema: explicitly for the 4xx codes a client must handle on that route, and through `default` for the rest. `POST /contact` also documents 503 (human check unavailable) and the `Retry-After` header on 429; `POST /studio/posts` documents `Location` on 201.
- Shared schemas (the post, the summaries, pages, tags, `Problem`, request bodies) appear once, as named components.
- Timestamps are documented as `format: date-time`.
- Three checks inside `npm test`, so CI needs no change: the generated document must equal the committed file, it must be valid OpenAPI 3.1, and every operation must carry the parts listed above.
- New dev dependency `@seriousme/openapi-schema-validator` for the validity check.

No route's behaviour changes: paths, status codes, bodies and headers stay as they are. Problem bodies now pass through the response serializer, which drops fields outside the `Problem` schema; today's bodies have none.

## Capabilities

### New Capabilities
- `api-contract`: the API's OpenAPI document: where it lives, what it must describe for each route, and how it is kept equal to the code.

### Modified Capabilities

None. Existing requirements describe route behaviour, which doesn't change.

## Out of scope

- Type generation for clients (`openapi-typescript`). It belongs to the web post list change (28 Jan), where `web/` first consumes the file. Its current release (7.13.0) declares a peer dependency on TypeScript 5, and this repo uses 6.0, so that change has to settle the version too.
- A contract linter (Spectral or Redocly). The validity check and the guard test cover validity and completeness; style rules wait for a second contract (links/) or an outside client.
- Serving the document or a docs UI (`/openapi.json`, `@fastify/swagger-ui`).
- A security scheme. `/studio` routes are described as intended for owner use and currently unauthenticated, until login (7 Mar). The document declares no `security` and no `securitySchemes`.
- A test that fails when a test run sees a status code the document doesn't list for that route (goes to the backlog).
- Versioning policy for the contract beyond `info.version`.
- Any change to routes, status codes, fields or error texts.

## Impact

- Code: `api/src/app.ts` (register `@fastify/swagger` and the shared schemas before the routes), the schema modules `api/src/posts/schemas.ts`, `api/src/contact/schemas.ts`, `api/src/problem.ts` (a `Problem` schema), the route plugins (`api/src/posts/public-routes.ts`, `api/src/posts/studio-routes.ts`, `api/src/contact/routes.ts`, `api/src/health/routes.ts`), a new `api/src/openapi/` module (the list of named components, the document builder and the write script) with its tests.
- New file `api/openapi.yaml`, and two scripts in `api/package.json`: `openapi` (writes the file) and `openapi:validate` (runs the approved validator's CLI on it).
- Dependencies: `@fastify/swagger` 9.x (runtime) and `@seriousme/openapi-schema-validator` 2.x (dev), both approved in explore.
- Docs: `api/README.md` (where the contract is and how to regenerate it; the errors paragraph that calls `openspec/specs/` "the full contract" tells the machine-readable HTTP contract apart from the behaviour specs), `docs/decisions/ADR-001-why-fastify.md` (every statement that OpenAPI comes later, that bodyless and error responses have no schema, and that no guard covers new routes), `docs/backlog.md` (the "OpenAPI tooling" item keeps only the linter and type generation; the "Response-schema guard" item is replaced by the guard test; a new item for the status-code coverage test).
- No migration, no CI workflow change.
