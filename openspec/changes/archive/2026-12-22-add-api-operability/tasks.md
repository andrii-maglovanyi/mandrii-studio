# Tasks

## 1. Dependency

- [x] 1.1 Install `pino-pretty` 13.2.0 as a devDependency of `api/` (approved). Verify `npm ls pino-pretty -w api` shows it, the lockfile changes only for it and its dependencies, and `npm test`, `npm run lint` and `npm run typecheck` still exit 0.

## 2. Configuration checked at startup

- [x] 2.1 Start with failing tests in `config.test.ts` for `readConfig` (design §3): "NODE_ENV=staging is rejected naming the allowed values", "PORT=abc and NODE_ENV=prod are both reported", "production requires PORT and HOST", "test and development default to 127.0.0.1:3000", "LOG_LEVEL defaults to info", "LOG_LEVEL=WARN is read as warn", "LOG_LEVEL=verbose is rejected naming the allowed values", "empty values count as unset". Replace `readServerConfig` with `readConfig`, and move the existing `readServerConfig` tests to it (their assertions change because the spec changes the return shape). Verify all config tests pass.
- [x] 2.2 Start with a failing test in a new `server.test.ts` (design §9, child-process helper): "PORT=abc exits 1, stderr names PORT, holds no stack trace". Today it exits 1 with a stack trace, so the stack-trace assertion fails. Make `server.ts` print the errors and exit 1 before building the app. Add "PORT=abc and NODE_ENV=prod are both named on stderr" and "PORT=0 starts and GET /health responds 200"; the last one passes from the start, so prove it can fail by making `server.ts` exit before listening, then revert. Verify the tests pass and `api/README.md` has a table of `NODE_ENV`, `PORT`, `HOST` and `LOG_LEVEL` with defaults per mode.

## 3. Request ids

- [x] 3.1 Start with failing tests in a new `request-id.test.ts` using `app.inject`: "response has X-Request-Id", "two requests get different ids", "valid client id abc-123 is reused", "base64-style id aGVsbG8+d29ybGQ/IQ== is reused", "201-character id is replaced and the request still gets 200", "id with a space or quote is replaced", "duplicate X-Request-Id headers are replaced", "404 has X-Request-Id", "malformed URL 400 has X-Request-Id". Add `genReqId` and `applyRequestId`, called from the first `onRequest` hook and from `frameworkErrorHandler` (design §1). Verify the tests pass.
- [x] 3.2 Start with failing tests that capture log lines through `buildApp({ logger })`: "a replaced id logs one info line holding the new id and the sent value, and nothing at warn or above", "a 5000-character id is logged cut to 200", "a replaced id on a malformed URL is logged too", "a valid id logs no replaced-id line". Add the log line to `applyRequestId` (design §1). Verify the tests pass.
- [x] 3.3 Write tests that capture log lines: "every log line of an invalid POST sent with X-Request-Id trace-1 has requestId trace-1" and "the error-level line of a 500 has the same requestId as the response header". Set `requestIdLogLabel: 'requestId'` in `buildApp` (design §1); the field-name assertion fails until then. The id-match assertions may pass as soon as 3.1 is done, because Fastify adds the id to request logs. If so, prove they can fail: log one line through `app.log` instead of `request.log` in the `onError` hook and watch the first test fail, then remove `genReqId` and watch the client-id assertion fail. Revert. Verify the tests pass and the README describes `X-Request-Id` and the replacement rule.
- [x] 3.4 Start with failing tests in `problem.test.ts` and `posts.test.ts`: "400 body has requestId trace-1", "404 body's requestId equals the header", "malformed URL body's requestId equals the header", "500 body's requestId equals the header and the error log line's requestId". Add `requestId` in `sendProblem` (design §2). Update the existing tests that compare a whole problem body with `toEqual`, because the spec now adds a field. Verify the tests pass and the README lists `requestId` among the error fields.

## 4. Logging

- [x] 4.1 Start with failing tests in a new `logging.test.ts`: build the app with `loggerOptions('production', 'info')` writing to a capture stream, add a test route that logs `request.headers` and the reply's headers, send `Authorization: Bearer s3cret` and `Cookie: session=s3cret` and have the route set `Set-Cookie: session=s3cret`. Assert no line contains `s3cret` and each line parses as JSON with `level`, `time` and `msg`. Add `loggerOptions(mode, level)` with the redact paths (design §4). Verify the tests pass, and that removing one redact path makes a test fail.
- [x] 4.2 Start with failing tests in `logging.test.ts`: "at level warn a successful request writes no line" and "at level info a request.log.debug line is not written while the info lines are". Pass the level through `loggerOptions` (design §4). Verify the tests pass, and that hard-coding `info` makes the first one fail.
- [x] 4.3 Start with failing tests in `server.test.ts`: "NODE_ENV=production writes only JSON lines to stdout", "development writes lines that aren't JSON" and "LOG_LEVEL=verbose exits 1 naming LOG_LEVEL". Pass `loggerOptions(config.mode, config.logLevel)` from `server.ts`, replacing `logger: true`. Verify the tests pass and the README says production logs are JSON, development logs are readable, and how to use `LOG_LEVEL`.

## 5. Shutdown

- [x] 5.1 Start with a failing test in a new `shutdown.test.ts`: listen on port 0 with a test app that has a slow route, open a keep-alive connection, start a slow request, call `app.close()`, then send a second request on the same connection. Assert the slow request gets its normal 200 and the second gets 503 `application/problem+json` with `Connection: close`, `X-Request-Id` and `requestId`. Today Fastify's built-in 503 is plain JSON, so it fails. Add the `closing` flag, the `onRequest` hook and `return503OnClosing: false` (design §5). Verify the test passes.
- [x] 5.2 Start with failing tests for `handleShutdown` using an `EventEmitter` for signals and a spy for `exit`: "in-flight request finishes, then exit(0)", "a new connection is refused after SIGTERM", "idle SIGTERM exits 0", "request still running after timeoutMs logs shutdown timed out and exits 1" (short `timeoutMs`), "second signal exits 1 at once". Add `shutdown.ts` (design §5). Verify the tests pass.
- [x] 5.3 Start with failing tests in `server.test.ts`: "SIGTERM on an idle server exits 0 and logs shut down" (today `void app.close()` never logs it) and "a port already in use exits 1 and logs address already in use". Wire `handleShutdown` and the listen error handling into `server.ts`. Verify the tests pass and the README describes shutdown and exit codes.

## 7. Audit fixes

- [x] 7.1 Start with a failing test in `posts.test.ts`: "10 000 unknown fields give 20 errors, a detail with the total and a body under 4 000 characters". Cap `errors` in `setErrorHandler` and say the total in `detail` (design §6). Verify the test passes and the existing several-missing-fields test is unchanged.
- [x] 7.2 Start with failing tests in `problem.test.ts`: "an invalid body logs one info line with status, path, code and 3 invalid fields and no stack" and "10 000 unknown fields keep every log line under 2 000 characters". Log 4xx without `err` in the `onError` hook, keep `err` for 5xx (design §6). Verify the tests pass, the existing 500-logging tests still pass, and remove the backlog line about 4xx stack traces.
- [x] 7.3 Start with a failing test in `logging.test.ts`: "GET /posts?token=SECRET123 writes no line containing SECRET123, and the incoming-request line has url /posts". Add the `req` serializer to `loggerOptions` (design §7) and pass the same options in tests that check request lines. Verify the test passes.
- [x] 7.4 Start with failing tests in `config.test.ts`: PORT ` `, `1e3`, `0x50`, `3000.0` and `+80` are rejected, and a HOST of spaces is rejected (design §3). Verify the tests pass.
- [x] 7.5 Replace the fixed sleeps in `server.test.ts` and `shutdown.test.ts` with polling until a condition or a deadline (test-only refactor, assertions unchanged). Verify the suite passes three runs in a row.
- [x] 7.6 Remove `--passWithNoTests` from `api/package.json`. Verify `npm test` passes, and that Vitest now exits 1 when it finds no test files (`npx vitest run --dir src/none -w api` or similar).
- [x] 7.7 Fix the docs: ADR-001 names the log field `requestId` and says the no-leak test covers the posts routes; the README says a production-only install can't start yet. Add backlog lines for a production build, invisible-character titles, `GET /posts/`, the 400-vs-415 content types and a response-schema guard for every route. Verify by reading the diffs.

## 8. Review fixes

- [x] 8.1 Start with a failing test in `problem.test.ts`: "a thrown error with status 400 and message secret=db-password gets a generic detail". Allow only Fastify's fixed client-error messages through (design §8). Verify the test passes and the malformed-JSON and 415 tests still show Fastify's message.
- [x] 8.2 Start with a failing test in `logging.test.ts`: "a route that logs { req: {} } still answers 200". Make the `req` serializer total (design §8). Verify the test passes.
- [x] 8.3 Start with failing tests in `problem.test.ts`: "an unknown route logs one rejection line with status 404 and the path", "a malformed URL logs one rejection line with status 400", "a malformed URL with ?token=abc has detail The request URL is malformed. and token=abc appears in neither body nor logs". Add `logRejected` and call it from the three paths (design §8). Verify the tests pass.
- [x] 8.4 Tests for the edges: exactly 20 invalid fields keep the plain detail and 21 get the total (prove by changing `<=` to `<`); PORT 0, 65535 and 65536; a padded HOST is rejected (failing first). Verify the tests pass.
- [x] 8.5 Start with a failing test in `request-id.test.ts`: "an empty X-Request-Id is replaced without a log line". Treat empty as absent (design §8). Then add a `shutdown.test.ts` test "close() rejecting logs shutdown failed and exits 1" and prove it can fail. Verify the tests pass.
- [x] 8.6 Fix the README: the request-id and problem+json guarantees exclude raw parser errors, and header redaction covers Fastify's header objects. Add a backlog line for computing the validation summary once. Verify by reading the diff.

## 9. Integration check

- [x] 9.1 From the repo root run `npm test`, `npm run lint` and `npm run typecheck` (all exit 0). With `npm run dev -w api`: curl with a valid, an invalid and no `X-Request-Id`, and check the header, the error body's `requestId`, the info line for the invalid one, and that the readable log lines share the id; start with `NODE_ENV=production PORT=3000 HOST=127.0.0.1` and check the lines are JSON; start with `LOG_LEVEL=warn` and check a request writes nothing; send `kill -TERM` and check the exit code is 0; start with `PORT=abc` and check the message. Save the outputs in the PR description.

## 10. Final review fixes

- [x] 10.1 Start with failing tests in `problem.test.ts`: "an error that borrows FST_ERR_CTP_INVALID_JSON_BODY with message forged-secret gets the fixed JSON detail", plus a table test that each mapped Fastify error (empty JSON, body too large, wrong Content-Length, bad JSON, media type) gets its fixed detail. Replace the code set with a code-to-detail map (design §8). Verify the tests pass.
- [x] 10.2 Start with failing tests in `posts.test.ts`: "a missing post logs exactly one rejection line with 404 and the path" and "a taken slug logs exactly one rejection line with 409". Add `sendRejectedProblem` and use it in the post routes (design §8). Verify the tests pass and validation errors still log one line.
- [x] 10.3 Start with failing tests: "an overlong post id gets 414 The request URL is too long." and "a 5xx framework error keeps its status, gets the generic detail and an error-level line" (unit test calling `frameworkErrorHandler`). Map framework errors by code (design §8) and move the stale comment. Verify the tests pass.
- [x] 10.4 Start with failing tests: "a 900 000-character unknown field name comes back cut to 200 characters in a body under 2 000 characters" and "a req whose url getter throws is logged as {} and the request still answers 200". Cut field names after de-duplicating; guard the serializer with try/catch (design §6, §8). Verify the tests pass.
- [x] 10.5 Fix the README's list of Fastify errors with fixed details and mention 414. Verify by reading the diff.
- [x] 10.6 Rerun `npm test`, `npm run lint`, `npm run typecheck` and `openspec validate --all --strict`, and the live checks for a forged code, a missing post, a taken slug, an overlong id and a long field name. Save the outputs in the PR description.
- [x] 10.7 Start with a failing test in `problem.test.ts`: "error codes constructor, toString, __proto__ and hasOwnProperty get the generic detail". Look details up in a `Map` instead of an object (design §8). Move the async-constraint test to `routerOptions` so no FSTDEP022 warning is printed, and drop the repeated malformed-URL sentence from design §8. Verify the tests pass with no warning in the output.

## Workflow follow-up

- Run `requesting-code-review` on the branch commits.
- Archive the change with `openspec-archive-change` so the spec updates merge with the code.
- Finish with `finishing-a-development-branch` (push and open a PR; CI runs on it).
