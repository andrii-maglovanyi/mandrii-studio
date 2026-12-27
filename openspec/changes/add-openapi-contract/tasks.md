# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module; add a stub that returns a wrong value first) before the code changes. A test that passes before its code exists is proven able to fail by breaking the code it guards, and that's noted in the commit. From task 2.2 on, each task ends with `npm run openapi -w api`, and the regenerated `api/openapi.yaml` is committed with it. Commit after each task. Tests need Docker running (the `postgres` service in `compose.yaml`).

The contract tests live in `api/src/openapi/contract.test.ts`. The completeness rules (design.md §8, item 3) are one pure function over a document that returns a list of problems, each naming its route. It's unit-tested with small hand-written documents, and asserted to return nothing for the real one. Tasks 4.1, 5.1 and 6.1 each add their rules to it.

## 1. Dependencies

- [ ] 1.1 Add `@fastify/swagger` (9.x) to `api` `dependencies` and `@seriousme/openapi-schema-validator` (2.x) to `api` `devDependencies`. Nothing uses them yet, so there's no test. Verify:
  - `npm ci` succeeds with `engine-strict` on
  - `git diff package-lock.json` adds only them and their dependencies (`json-schema-resolver`, `openapi-types`, `ajv-draft-04` and whatever those need), none with an install script
  - `npm audit` reports nothing moderate or higher
  - `npm test`, `npm run lint` and `npm run typecheck` pass

## 2. The document and its drift check

- [ ] 2.1 Generate the document. Start with a failing test: the document from `buildOpenApiDocument()` (`api/src/openapi/document.ts`, first a stub returning `openapi: 3.0.0`) declares `openapi: 3.1.0` and passes the validator. Then register `@fastify/swagger` in `buildApp` before the route plugins (OpenAPI 3.1.0; `info` as in design.md §2), and build the document as in design.md §3. Then add tests:
  - it lists `GET /posts/{slug}`, `PATCH /studio/posts/{id}`, `POST /contact` and `GET /health`, each once
  - no operation uses HEAD
  - `GET /openapi.json`, `GET /openapi.yaml` and `GET /documentation` respond 404 problem+json. This passes before the plugin is registered, so prove it can fail: add a temporary `/openapi.json` route, watch it go red, then remove it.

  Verify: the tests pass, `npm test`, `npm run lint` and `npm run typecheck` pass.

- [ ] 2.2 Commit the file and check it. Start with a failing drift test: the generated document equals the contents of `api/openapi.yaml`, read as an empty string when the file is missing, so the first run fails on the assertion. Its message names `npm run openapi -w api`. Add `api/src/openapi/write.ts` and the `openapi` script in `api/package.json`, then generate and commit `api/openapi.yaml`. Add a test that two builds give the same string. Prove the drift test can fail: edit one line of `api/openapi.yaml`, see it go red with the command in its message, then revert.
  - Docs: in `api/README.md`, a "Contract" section (where the file is, that it's generated, how to regenerate it, that the drift test fails when it's stale). In `docs/decisions/ADR-001-why-fastify.md`, replace "That document isn't generated yet" with where it now lives, as a dated update line like the existing one. In `docs/backlog.md`, the "OpenAPI tooling" item keeps the linter and type generation only, and notes that `openapi-typescript` 7.13.0 declares a peer dependency on TypeScript 5.
  - Verify: running `npm run openapi -w api` again leaves `git status` clean, and `npm test` passes.

## 3. Named components

- [ ] 3.1 Name the shared shapes. Start with a failing test: the 200 responses of `GET /studio/posts/{id}` and `PATCH /studio/posts/{id}` both reference `#/components/schemas/Post` (today the post is inlined). Give the schemas in design.md §6 their `$id` (all but `Problem` and `FieldError`, which come in 5.1), add them with `app.addSchema` in `buildApp`, and add the `transform` that swaps registered `$id`s for `$ref`s in `body` and `response` only. Then add tests:
  - the request bodies of `POST /studio/posts`, `PATCH /studio/posts/{id}`, `PUT /studio/posts/{id}/tags` and `POST /contact` reference `NewPost`, `PostChanges`, `TagsUpdate` and `ContactMessage`
  - `GET /posts` still lists `limit` and `cursor` as query parameters, and `GET /posts/{slug}` lists `slug` as a path parameter
  - each named component appears once under `components.schemas`

  Prove handler types survive: make one handler return a number for `slug`, see `npm run typecheck` fail, then revert. Verify: the full suite passes (Ajv and the serializer accept the shared `$id`s on every route), lint and typecheck pass, and `api/openapi.yaml` is regenerated.

## 4. Success responses

- [ ] 4.1 Document the real success responses. Start with a failing test: `DELETE /studio/posts/{id}`, `DELETE /studio/posts/{id}/publication` and `POST /contact` document 204, 204 and 202 with no `content`, and none of them documents 200. Move every success response to the content form with a description, and declare the bodyless ones as in design.md §4. Then add tests:
  - `POST /studio/posts` documents 201 with `Post` and a `Location` header
  - add the rules "at least one 2xx" and "no response described as `Default Response`" to the completeness check, unit-tested with a document missing each, and asserted clean on the real one
  - the existing route tests for 204 and 202 still pass with empty bodies

  Docs: remove the "Response-schema guard" item from `docs/backlog.md`, since the completeness check replaces it. Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

## 5. Error responses

- [ ] 5.1 One `Problem` schema and a `default` response everywhere. Start with a failing test: every operation has a `default` response of `application/problem+json` that references `#/components/schemas/Problem`. Add the rule to the completeness check, unit-tested with a document missing it. Add `Problem` and `FieldError` (TypeBox, with `$id`, matching the `Problem` interface) and the helper from design.md §5 to `api/src/problem.ts`, and use it on every route. Then add route tests that problem bodies are unchanged:
  - `GET /posts/nothing` responds 404 with exactly `type`, `title`, `status`, `detail`, `instance` and `requestId`
  - `POST /studio/posts` with slug "Bad Slug" responds 400 with an `errors` entry for `slug`
  - `GET /posts` with a store that throws responds 500 problem+json

  These pass before the schema exists, so prove they can fail: drop `requestId` from the `Problem` schema's properties, see the first test go red, then revert. Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

- [ ] 5.2 List each route's 4xx codes. Start with a failing test: `POST /studio/posts`, `PATCH /studio/posts/{id}`, `PUT /studio/posts/{id}/tags` and `POST /contact` each document 400, 413 and 415 as problem+json. Add the codes from design.md §5 to every route. Then add tests for the rest of the spec's "Error responses are documented as problem+json" scenarios:
  - 404 on every `{id}` operation, on `GET /posts/{slug}` and on `GET /tags/{slug}/posts`
  - 409 on the three slug and tag writers
  - 400 on both paged lists
  - 429 with a `Retry-After` header, and 503, on `POST /contact`

  Docs: add a `docs/backlog.md` item for a test that fails when a test run sees a status code the document doesn't list for that route (proposal, Out of scope). Verify: the full suite passes (including the rate-limit and Turnstile tests, whose 429 and 503 bodies now go through the schema), and `api/openapi.yaml` is regenerated.

## 6. Operation names

- [ ] 6.1 Name and tag every operation. Start with failing completeness rules, unit-tested with small documents: a missing `operationId`, a duplicate one (naming both routes), a missing or unknown tag, a missing `summary`, and a `studio` operation without the owner note. Then assert the real document is clean, which fails until the routes are named. Add the `operationId`s and tags from design.md §7, a `summary` to each route, and the owner note to each studio route's description. Add a test that `DELETE /studio/posts/{id}` declares no `security`. Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

## 7. Timestamps

- [ ] 7.1 Document timestamps as `date-time`. Start with a failing test: in the `Post` component, `createdAt` and `updatedAt` are `date-time` strings and `publishedAt` is a `date-time` string or null, and in `PostSummary` and `PublicPost`, `publishedAt` is a `date-time` string. Add `format: 'date-time'` to those response fields. The existing timestamp tests (`isoTimestamp` in `api/src/testing/post-helpers.ts`) show the values sent are unchanged. Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

## 8. Integration check

- [ ] 8.1 Run everything once more on the finished branch: `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate --all --strict`. Run `npm run openapi -w api` and check that `git status` stays clean. Run `npx -w api validate-api openapi.yaml` (the validator's own CLI) on the committed file. Read `api/openapi.yaml` once from top to bottom against the spec, and check each route's documented status codes against its row in `api/README.md`'s endpoint table.

## Workflow follow-up

- Request code review (`requesting-code-review`), then archive the change (`openspec-archive-change`), then finish the branch and open the PR (`finishing-a-development-branch`).
