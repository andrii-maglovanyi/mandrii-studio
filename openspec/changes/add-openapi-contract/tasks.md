# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module; add a stub that returns a wrong value first) before the code changes. A test that passes before its code exists is proven able to fail by breaking the code it guards, and that's noted in the commit. From task 2.2 on, each task ends with `npm run openapi -w api`, and the regenerated `api/openapi.yaml` is committed with it. Commit after each task. Tests need Docker running (the `postgres` service in `compose.yaml`).

The contract tests live in `api/src/openapi/contract.test.ts`. The completeness rules (design.md §8, item 3) are one pure function over a document that returns a list of problems, each naming its route. It's unit-tested with small hand-written documents, and asserted to return nothing for the real one. Tasks 4.1, 5.2 and 6.1 add rules to it.

## 1. Dependencies

- [ ] 1.1 Add `@fastify/swagger` (9.x) to `api` `dependencies` and `@seriousme/openapi-schema-validator` (2.x) to `api` `devDependencies`. Nothing uses them yet, so there's no test. Verify:
  - `npm ci` succeeds with `engine-strict` on
  - `git diff package-lock.json` adds only them and their dependencies (`json-schema-resolver`, `openapi-types`, `ajv-draft-04` and whatever those need), none with an install script
  - `npm audit` reports nothing moderate or higher
  - `npm test`, `npm run lint` and `npm run typecheck` pass

## 2. The document and its drift check

- [ ] 2.1 Generate the document. Start with a failing test: the document from `buildOpenApiDocument()` (`api/src/openapi/document.ts`, first a stub returning `openapi: 3.0.0`) declares `openapi: 3.1.0` and passes the validator. Then register `@fastify/swagger` in `buildApp` before the route plugins (OpenAPI 3.1.0; `info` as in design.md §2), and build the document as in design.md §3. Then add tests:
  - the set of method and path pairs is exactly the 14 operations in design.md §7, no more and no fewer (this also shows there's no HEAD operation)
  - `GET /openapi.json`, `GET /openapi.yaml` and `GET /documentation` respond 404 problem+json. This passes before the plugin is registered, so prove it can fail: add a temporary `/openapi.json` route, watch it go red, then remove it.

  Verify: the tests pass, `npm test`, `npm run lint` and `npm run typecheck` pass.

- [ ] 2.2 Commit the file and check it. Start with a failing drift test: the generated document equals the contents of `api/openapi.yaml`, read as an empty string when the file is missing, so the first run fails on the assertion. Its message names `npm run openapi -w api`. Add `api/src/openapi/write.ts`, and the `openapi` and `openapi:validate` scripts in `api/package.json` (design.md §3 and §8). Then generate and commit `api/openapi.yaml`. Add a test that two builds give the same string. Prove the drift test can fail: edit one line of `api/openapi.yaml`, see it go red with the command in its message, then revert.
  - `api/README.md`:
    - add a "Contract" section: where the file is, that it's generated, how to regenerate and validate it, and that the drift test fails when it's stale
    - in the errors paragraph, replace "The full contract is in `openspec/specs/`" with wording that names `api/openapi.yaml` as the HTTP contract and `openspec/specs/` as the behaviour requirements
  - `docs/decisions/ADR-001-why-fastify.md`: add a dated update line like the existing one. Rewrite the statements this task makes stale:
    - "That document isn't generated yet" (Context)
    - "and, later, the OpenAPI document" (Consequences)
    - "OpenAPI generation from route schemas, when it is added, ..." (Revisit when)

    The response-schema statements change in 4.1 and 5.1.
  - `docs/backlog.md`: the "OpenAPI tooling" item keeps the linter and type generation only, and notes that `openapi-typescript` 7.13.0 declares a peer dependency on TypeScript 5.
  - Verify:
    - running `npm run openapi -w api` again leaves `git status` clean
    - `npm run openapi:validate -w api` reports the file valid
    - `npm test` passes

## 3. Named components

- [ ] 3.1 Component machinery, with `Post` first. Start with a failing test: the 200 responses of `GET /studio/posts/{id}` and `PATCH /studio/posts/{id}` both reference `#/components/schemas/Post` (today the post is inlined). Add the three pieces from design.md §6:
  - the `refResolver` naming
  - registration of reference-form copies with `app.addSchema` in `buildApp`, through one function that derives the copy
  - the `transform` for `body` and `response`

  Give `PostResponse` the `$id` `Post`. Then add a test that the keys of `components.schemas` are exactly `["Post"]` (no `def-*`). Prove handler types survive: make the `GET /studio/posts/{id}` handler return a number for `slug`, see `npm run typecheck` fail, then revert. Verify: the full suite passes, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

- [ ] 3.2 Name the response shapes. Start with a failing test from the spec's "Nested reuse" scenario: `PostList` items reference `Post`, `PostPage` items reference `PostSummary`, and the tags of `Post`, `PostSummary` and `PublicPost` reference `Tag`. Give `PostList`, `PostSummary`, `PostPage`, `PublicPost`, `Tag`, `TagList` and `Health` their `$id`s. Make `PostResponse` use the one `Tag` schema instead of its own inline tag object (design.md §6 table). Update the exact component-key test to these names plus `Post`. Verify:
  - the post route tests still pass, including the tests that check fields outside the schema are never sent
  - lint and typecheck pass
  - `api/openapi.yaml` is regenerated

- [ ] 3.3 Name the request bodies. Start with a failing test: the request bodies of `POST /studio/posts`, `PATCH /studio/posts/{id}`, `PUT /studio/posts/{id}/tags` and `POST /contact` reference `NewPost`, `PostChanges`, `TagsUpdate` and `ContactMessage`. Give those schemas their `$id`s; `PostChanges` gets its own, not the one `NewPost` has (design.md §6). Then add the "Parameters stay expanded" test: `limit` and `cursor` on `GET /posts` and `id` on `GET /studio/posts/{id}` are parameters, not `$ref`s. Update the exact component-key test. Verify:
  - the validation tests in `posts.test.ts`, `post-tags.test.ts`, `contact.test.ts` and `problem.test.ts` still pass, which shows Ajv accepts the shared `$id`s and still rejects bad bodies with the same `errors`
  - `api/openapi.yaml` is regenerated

## 4. Success responses

- [ ] 4.1 Document the real success responses. Start with a failing test: `DELETE /studio/posts/{id}`, `DELETE /studio/posts/{id}/publication` and `POST /contact` document 204, 204 and 202 with no `content`, and none of them documents 200. Move every success response to the content form with a description, and declare the bodyless ones as in design.md §4. Then add tests:
  - `POST /studio/posts` documents 201 with `Post` and a `Location` header
  - add the rules "at least one 2xx" and "no response described as `Default Response`" to the completeness check, unit-tested with a document missing each, and asserted clean on the real one
  - the existing route tests for 204 and 202 still pass with empty bodies

  Docs:
  - remove the "Response-schema guard" item from `docs/backlog.md`, since the completeness check replaces it
  - in ADR-001, rewrite the statements that no-content responses need no schema and that nothing enforces response schemas for new routes (point 2, and the Consequences bullet on leaking fields)

  Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

## 5. Error responses

- [ ] 5.1 The `Problem` schema, on the public and health routes. Start with a failing test: `GET /posts/{slug}` documents a `default` response of `application/problem+json` that references `#/components/schemas/Problem`. Add `Problem` and `FieldError` to `api/src/problem.ts` (TypeBox, `$id`s, matching the `Problem` interface) and register them with `app.addSchema` (design.md §6, leaves first). Add the helper from design.md §5 and use it for `default` on the four public routes and `GET /health`. Then add tests:
  - `Problem.errors` items reference `FieldError`
  - `GET /posts/nothing` responds 404 with exactly `type`, `title`, `status`, `detail`, `instance` and `requestId`
  - `GET /posts` with a store that throws responds 500 problem+json

  The two body tests pass before the schema exists, so prove they can fail: drop `requestId` from the `Problem` schema's properties, see the first go red, then revert. Docs: in ADR-001 point 2, error responses now have a schema too. Verify: suite, lint and typecheck pass, the component-key test lists `Problem` and `FieldError`, and `api/openapi.yaml` is regenerated.

- [ ] 5.2 `default` on the studio and contact routes. Start with a failing completeness rule: an operation without a `default` problem+json response is reported with its route, unit-tested with a small document. Then assert it on the real document, which fails until the eight studio routes and `POST /contact` get `default`. Add it to them. Then add a test that `POST /studio/posts` with slug "Bad Slug" still responds 400 with an `errors` entry for `slug`. Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

- [ ] 5.3 Explicit 4xx on public and studio routes. Start with a failing test: `POST /studio/posts`, `PATCH /studio/posts/{id}` and `PUT /studio/posts/{id}/tags` each document 400, 413 and 415 as problem+json. Add the codes from design.md §5 to the public and studio routes. Then add tests:
  - 404 on every `{id}` operation, on `GET /posts/{slug}` and on `GET /tags/{slug}/posts`
  - 409 on the three slug and tag writers
  - 400 on both paged lists

  Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

- [ ] 5.4 Explicit 4xx and 503 on `POST /contact`. Start with a failing test: `POST /contact` documents 400, 413, 415, 429 with a `Retry-After` header, and 503, each as problem+json. Add them. Docs: add a `docs/backlog.md` item for a test that fails when a test run sees a status code the document doesn't list for that route (proposal, Out of scope). Verify: the full suite passes, including the rate-limit and Turnstile tests, whose 429 and 503 bodies now go through the schema. `api/openapi.yaml` is regenerated.

## 6. Operation names

- [ ] 6.1 The naming rules, and the public, health and contact operations. Start with failing completeness rules, each unit-tested with a small document:
  - a missing `operationId`, and a duplicate one (naming both routes)
  - a missing or unknown tag
  - a missing `summary`
  - a `studio` operation without the owner note ("intended for owner use; currently unauthenticated")
  - an operation with `security`, and a document with `components.securitySchemes`

  Then assert the real document's public, health and contact operations are clean, which fails until they're named. Add their `operationId`s and tags from design.md §7 and a `summary` each. Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

- [ ] 6.2 Name the studio operations. Start by widening the real-document assertion to every operation, which fails on the eight studio routes. Add their `operationId`s, tags, summaries and the owner note. Add a test that no operation has `security` and the document has no `components.securitySchemes`. Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

## 7. Timestamps

- [ ] 7.1 Document timestamps as `date-time`. Start with a failing test:
  - in the `Post` component, `createdAt` and `updatedAt` are `date-time` strings and `publishedAt` is a `date-time` string or null
  - in `PostSummary` and `PublicPost`, `publishedAt` is a `date-time` string

  Add `format: 'date-time'` to those response fields. The existing timestamp tests (`isoTimestamp` in `api/src/testing/post-helpers.ts`) show the values sent are unchanged. Verify: suite, lint and typecheck pass, and `api/openapi.yaml` is regenerated.

## 8. Integration check

- [ ] 8.1 Run everything once more on the finished branch:
  - `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate --all --strict`
  - `npm run openapi -w api`, then check that `git status` stays clean
  - `npm run openapi:validate -w api` on the committed file
  - read `api/openapi.yaml` once from top to bottom against the spec, and check each route's documented status codes against its row in `api/README.md`'s endpoint table
  - grep ADR-001 and `api/README.md` for "later", "not generated", "no response schema" and "full contract", so no stale statement is left

## Workflow follow-up

- Request code review (`requesting-code-review`), then archive the change (`openspec-archive-change`), then finish the branch and open the PR (`finishing-a-development-branch`).
