# Tasks

## 1. Workspace and api package

- [ ] 1.1 Create root `package.json` (workspaces `["api"]`, `engines.node >=26`, scripts `test`/`lint`/`typecheck` fanning out to workspaces), `tsconfig.base.json`, `eslint.config.js`, `.nvmrc` (`26`), and `api/package.json` + `api/tsconfig.json`; install the approved dependencies from design §8. Verify `npm install` succeeds under Node 26 and `npm test` (Vitest with `--passWithNoTests`), `npm run lint` and `npm run typecheck` all exit 0 from the repo root.

## 2. App skeleton, health and errors

- [ ] 2.1 Start with failing test `health.test.ts` › "GET /health returns 200 {status: ok}"; add `buildApp()` in `src/app.ts` (with the Ajv options from design §3) and the health route. Verify the test passes.
- [ ] 2.2 Start with failing tests `problem.test.ts` › "unknown route returns 404 problem+json", "POST /health returns 404 problem+json" and "unexpected error returns 500 without the error message" (using a throwing test-only route); add the not-found and error handlers in `src/problem.ts`. Verify the tests pass.
- [ ] 2.3 Add `src/server.ts` (PORT default 3000, HOST default 127.0.0.1) and `dev`/`start` scripts; add `api/README.md` with run and test commands and link it from the root README. Verify `npm run dev -w api` starts and `curl -i http://127.0.0.1:3000/health` returns 200 `{"status":"ok"}`.

## 3. Create posts

- [ ] 3.1 Start with failing test `posts.test.ts` › "valid post returns 201 draft with Location /posts/{id}"; add the `PostStore` interface, the in-memory store (injectable `now()` and id) and `POST /posts`. Verify the test passes and the body has exactly the fields in the spec's Post representation.
- [ ] 3.2 Start with failing tests for create validation: missing fields (one `errors` entry each for an empty object), invalid slug cases, blank title, over-long title and body, unknown field `status`, wrong type (`title: 123` not coerced), malformed JSON. Add the body schema and the validation-error mapping (`errors` with `field` and `message`). Verify the tests pass and nothing is stored after each rejected request.
- [ ] 3.3 Start with failing test "duplicate slug returns 409 and creates nothing"; add slug uniqueness to the store and the 409 mapping. Verify the test passes.

## 4. Read posts

- [ ] 4.1 Start with failing tests "GET /posts returns empty items" and "GET /posts lists posts oldest first"; add the list route with its response schema. Verify the tests pass.
- [ ] 4.2 Start with failing tests "GET /posts/{id} returns the post" and "GET /posts/{id} returns 404 for an unknown id and for a non-UUID id"; add the route. Verify the tests pass.

## 5. Change and delete posts

- [ ] 5.1 Start with failing tests "DELETE returns 204, then GET is 404 and the list omits it, and a repeated DELETE is 404" and "slug of a deleted post can be reused"; add `DELETE /posts/{id}`. Verify both tests pass.
- [ ] 5.2 Start with failing tests "PATCH title only leaves slug and body unchanged and moves updatedAt" (fake `now()`) and "PATCH with the post's own slug returns 200"; add `PATCH /posts/{id}`. Verify the tests pass and `id`, `status`, `createdAt` are unchanged.
- [ ] 5.3 Start with failing tests for PATCH errors: unknown id 404, empty object 400, invalid value 400, unknown field 400, slug taken by another post 409; each also checks the post is unchanged. Verify the tests pass.

## 6. Integration check

- [ ] 6.1 From the repo root run `npm test`, `npm run lint` and `npm run typecheck` (all exit 0), then with `npm run dev -w api` running, curl the full flow: create, duplicate create, list, get, patch, delete, repeat delete, and check status codes, `Location` and `content-type` match the specs.

## Workflow follow-up

- Run `requesting-code-review` on the branch commits.
- Archive the change with `openspec-archive-change` so the specs merge with the code.
- Finish with `finishing-a-development-branch`.
