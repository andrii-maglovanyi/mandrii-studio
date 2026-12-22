# Tasks

Apply starts after add-post-validation is merged and this branch is rebased on `main`.

## 1. Dependency

- [ ] 1.1 Install `pino-pretty` 13.2.0 as a devDependency of `api/` (only once the owner has approved it). Verify `npm ls pino-pretty -w api` shows it, the lockfile changes only for it and its dependencies, and `npm test`, `npm run lint` and `npm run typecheck` still exit 0.

## 2. Configuration checked at startup

- [ ] 2.1 Start with failing tests in `config.test.ts` for `readConfig` (design §2): "NODE_ENV=staging is rejected naming the allowed values", "PORT=abc and NODE_ENV=prod are both reported", "production requires PORT and HOST", "test and development default to 127.0.0.1:3000", "empty values count as unset". Replace `readServerConfig` with `readConfig`, and move the existing `readServerConfig` tests to it (their assertions change because the spec changes the return shape). Verify all config tests pass.
- [ ] 2.2 Start with a failing test in a new `server.test.ts` (design §5, child-process helper): "PORT=abc exits 1, stderr names PORT, holds no stack trace". Today it exits 1 with a stack trace, so the stack-trace assertion fails. Make `server.ts` print the errors and exit 1 before building the app. Add "PORT=abc and NODE_ENV=prod are both named on stderr" and "PORT=0 starts and GET /health responds 200"; the last one passes from the start, so prove it can fail by making `server.ts` exit before listening, then revert. Verify the tests pass and `api/README.md` has a table of `NODE_ENV`, `PORT` and `HOST` with defaults per mode.

## 3. Request ids

- [ ] 3.1 Start with failing tests in a new `request-id.test.ts` using `app.inject`: "response has X-Request-Id", "two requests get different ids", "valid client id abc-123 is reused", "129-character id is replaced and the request still gets 200", "id with a space or quote is replaced", "404 has X-Request-Id", "malformed URL 400 has X-Request-Id", "duplicate X-Request-Id headers are replaced". Add `genReqId` and the `onRequest` header hook (design §1), and set the header in `frameworkErrorHandler` if the malformed-URL test needs it. Verify the tests pass.
- [ ] 3.2 Write tests that capture log lines through `buildApp({ logger })`: "every log line of an invalid POST sent with X-Request-Id trace-1 holds reqId trace-1" and "the error-level line of a 500 holds the same id as the response header". These may pass as soon as 3.1 is done, because Fastify adds `reqId` to request logs. If so, prove they can fail: log one line through `app.log` instead of `request.log` in the `onError` hook and watch the first test fail, then remove `genReqId` and watch the client-id assertion fail. Revert. Verify the tests pass and the README describes `X-Request-Id`.

## 4. Logging

- [ ] 4.1 Start with failing tests in a new `logging.test.ts`: build the app with `loggerOptions('production')` writing to a capture stream, add a test route that logs `request.headers` and the reply's headers, send `Authorization: Bearer s3cret` and `Cookie: session=s3cret` and have the route set `Set-Cookie: session=s3cret`. Assert no line contains `s3cret` and each line parses as JSON with `level`, `time` and `msg`. Add `loggerOptions(mode)` with the redact paths (design §3). Verify the tests pass, and that removing one redact path makes a test fail.
- [ ] 4.2 Start with failing tests in `server.test.ts`: "NODE_ENV=production writes only JSON lines to stdout" and "development writes lines that aren't JSON". Pass `loggerOptions(config.mode)` from `server.ts`, replacing `logger: true`. Verify the tests pass and the README says production logs are JSON and development logs are readable.

## 5. Shutdown

- [ ] 5.1 Start with a failing test in a new `shutdown.test.ts`: listen on port 0 with a test app that has a slow route, open a keep-alive connection, start a slow request, call `app.close()`, then send a second request on the same connection. Assert the slow request gets its normal 200 and the second gets 503 `application/problem+json` with `Connection: close` and `X-Request-Id`. Today Fastify's built-in 503 is plain JSON, so it fails. Add the `closing` flag, the `onRequest` hook and `return503OnClosing: false` (design §4). Verify the test passes.
- [ ] 5.2 Start with failing tests for `handleShutdown` using an `EventEmitter` for signals and a spy for `exit`: "in-flight request finishes, then exit(0)", "a new connection is refused after SIGTERM", "idle SIGTERM exits 0", "request still running after timeoutMs logs shutdown timed out and exits 1" (short `timeoutMs`), "second signal exits 1 at once". Add `shutdown.ts` (design §4). Verify the tests pass.
- [ ] 5.3 Start with failing tests in `server.test.ts`: "SIGTERM on an idle server exits 0 and logs shut down" (today `void app.close()` never logs it) and "a port already in use exits 1 and logs address already in use". Wire `handleShutdown` and the listen error handling into `server.ts`. Verify the tests pass and the README describes shutdown and exit codes.

## 6. Integration check

- [ ] 6.1 From the repo root run `npm test`, `npm run lint` and `npm run typecheck` (all exit 0). With `npm run dev -w api`: curl with and without `X-Request-Id` and check the header and the readable log lines share the id; start with `NODE_ENV=production PORT=3000 HOST=127.0.0.1` and check the lines are JSON; send `kill -TERM` and check the exit code is 0; start with `PORT=abc` and check the message. Save the outputs for the PR description.

## Workflow follow-up

- Run `requesting-code-review` on the branch commits.
- Archive the change with `openspec-archive-change` so the spec updates merge with the code.
- Finish with `finishing-a-development-branch` (push and open a PR; CI runs on it).
