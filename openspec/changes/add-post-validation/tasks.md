# Tasks

## 1. Dependencies

- [x] 1.1 Install `typebox` and `@fastify/type-provider-typebox` in `api/` (approved in this change). Verify `npm ls` shows both, the lockfile changes only for them and their dependencies, and `npm test`, `npm run lint` and `npm run typecheck` still exit 0.

## 2. Schemas to TypeBox (refactor, behaviour unchanged)

- [x] 2.1 Move the posts schemas to `api/src/posts/schemas.ts` with TypeBox (design §1, PATCH body derived with `Type.Partial`), register the routes with `FastifyPluginCallbackTypebox`, and remove the hand-written `PostChanges`, `IdParams` and HTTP `NewPost` types from `routes.ts`. Verify the existing tests pass with no assertion changes; then break one rule per schema (create, patch, params, response) and watch a test fail for each; then remove `slug` from the create schema and watch `npm run typecheck` fail in the handler, proving the types now come from the schema. Revert each break.
- [x] 2.2 Convert `api/src/health/routes.ts` to TypeBox the same way. Verify the health test passes unchanged, and that changing the handler's value to `'down'` still makes it fail.

## 3. `instance` in problem bodies

- [x] 3.1 Start with failing tests in `problem.test.ts` and `posts.test.ts`: "unknown route has instance /nothing-here", "query string is left out of instance", "validation error has instance /posts", "409 has instance /posts", "malformed URL problem has an instance" and "500 has instance". Pass the request to `sendProblem` and set `instance` (design §3). Verify the tests pass and `api/README.md` lists `instance` among the error fields.

## 4. Logging in `onError`

- [x] 4.1 Write tests in `problem.test.ts` that capture log lines through `buildApp({ logger })`: "unexpected failure logs its message once at error level with its path, and the body doesn't contain it", "invalid body writes no error-level log" and "logged status matches the sent status for a 500 and a 400". Prove any test that passes before the change can fail by breaking the code. Then add `statusFor(error)`, use it in `setErrorHandler`, and move logging into an `onError` hook that logs with that status (design §4). Verify the tests pass, and that logging in both places, logging 4xx at error level, or giving the hook its own status rule each makes a test fail.

## 5. Internal fields can't leak

- [x] 5.1 Write the test "fields the store adds never reach the client" in `posts.test.ts`, using a store wrapper that adds `internalNote` to every post (design §5) and checking create, list, get and patch. It passes today, so prove it can fail: remove the response schema from one route at a time and watch it fail, reverting each. Verify the test passes.

## 6. Deliberate breaks and integration check

- [ ] 6.1 With `npm run dev -w api` running: temporarily make the `GET /posts` handler throw `new Error('secret detail')`, curl it, and record the 500 body (generic `detail`, has `instance`) and the log line (holds `secret detail`). Revert. Then send `POST /posts` with an extra `status` field and record the 400 body. Verify `git status` is clean afterwards and both outputs are saved for the PR description.
- [ ] 6.2 From the repo root run `npm test`, `npm run lint` and `npm run typecheck` (all exit 0), then curl create, invalid create, unknown route and a malformed URL on the dev server and check every error body has `type`, `title`, `status`, `detail` and `instance`.

## Workflow follow-up

- Run `requesting-code-review` on the branch commits.
- Archive the change with `openspec-archive-change` so the spec updates merge with the code.
- Finish with `finishing-a-development-branch` (push and open a PR; CI runs on it).
