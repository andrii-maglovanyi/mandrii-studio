# Design

## Context

This builds on add-post-validation (merged in PR #13). On `main`, `api/src/server.ts` calls `readServerConfig(process.env)` at the top level, builds the app with `logger: true` and calls `void app.close()` on SIGINT/SIGTERM. `api/src/config.ts` throws a plain `Error` for a bad `PORT`, so the process dies with a stack trace. `api/src/problem.ts` holds `sendProblem`, `statusFor`, the `onError` logging hook and `frameworkErrorHandler`. Tests capture log lines through `buildApp({ logger })`. See proposal.md for why.

Fastify 5.12.9 behaviour this design relies on (checked in `node_modules/fastify`):
- `request.id` comes from `genReqId`. The default is a counter (`req-1`, `req-2`…) that restarts with every process. The `requestIdHeader` option copies the incoming header **unchecked** (`req.headers[name] || genReqId(req)`).
- Every request's child logger adds `reqId: request.id` to each line (the field name is set by `requestIdLogLabel`), including Fastify's own "incoming request" and "request completed" lines and our `request.log` calls.
- The default `req` serializer logs method, url, host, remote address and port. It doesn't log headers.
- `app.close()` stops the listener, closes idle keep-alive connections (`forceCloseConnections: 'idle'`) and waits for requests in flight. A request that arrives on a still-open connection during close gets Fastify's built-in 503 when `return503OnClosing` is true (the default). That body is `{"error":"Service Unavailable",…}` with `application/json`, not problem+json.

## Goals / Non-Goals

**Goals:**
- Each concern lives in one small module that can be tested without starting a process: `config.ts`, `request-id.ts`, `logging.ts`, `shutdown.ts`. `server.ts` only wires them.
- A few tests start the real process to prove exit codes, standard error and log format.

**Non-Goals:**
- No change to routes or status codes, except the shutdown 503 becoming problem+json. Error bodies change only by gaining `requestId`.

## How the pieces fit (the concepts this change teaches)

**Request ids.** One id per request, put in every log line and echoed in the response header. When a user reports an error, the header value finds every log line of that request. Later, when the web app or the Go services call the API, they pass their own id in `X-Request-Id`, so one id covers the request across services. A client-chosen id proves nothing (anyone can send any value), so it's only used to group logs, never to authorize or deduplicate anything.

**Fail fast at startup.** A process that starts with a bad setting fails later, at a worse time: on the first request, or by listening on the wrong port. Checking everything first and exiting with a clear message turns a bad deploy into an obvious failed start. Exit code 1 tells the process manager (systemd on the host) the start failed, so it can report or retry.

**Graceful shutdown.** A deploy or restart sends SIGTERM. Exiting at once cuts off requests mid-flight, so a client sees a dropped connection even though it did nothing wrong. Graceful shutdown closes the door first (no new connections), lets the requests already inside finish, then exits. The deadline exists because the process manager eventually sends SIGKILL anyway. It's better to exit on our own terms with a log line than to be killed silently. Exit code 0 means "stopped as asked"; 1 means "stopped, but something was cut off".

**Structured logs.** In production, logs are read by tools (`journalctl`, `jq`, later a log service), so each line is one JSON object with fixed fields. A person reading a terminal in development wants short coloured lines. Same entries, two renderings.

## Decisions

### 1. Generate and validate the request id ourselves

`api/src/request-id.ts` exports a `genReqId(req)` passed to Fastify. It returns the incoming `x-request-id` if it matches `^[A-Za-z0-9._:+/=@-]{1,200}$`, otherwise `crypto.randomUUID()`. One helper, `applyRequestId(request, reply)`, sets the `X-Request-Id` response header and, when the client's value was replaced, logs one info line with `clientRequestId` (the sent value, cut to 200 characters). An `onRequest` hook registered first in `buildApp` calls it. `frameworkErrorHandler` calls it too, because a probe showed `onRequest` doesn't run on that path, while `request.id` is already set there.

How others do it:
- Heroku's router accepts a client id of 20 to 200 characters of letters, digits, `+ / = -`, and replaces anything else with a generated one ([Heroku: HTTP Request IDs](https://devcenter.heroku.com/articles/http-request-id)).
- Rails keeps the client's id but strips every character outside letters, digits, `_ - @` and cuts it to 255 ([ActionDispatch::RequestId](https://github.com/rails/rails/blob/main/actionpack/lib/action_dispatch/middleware/request_id.rb)).
- Proxies at the edge often ignore client ids altogether and always generate their own.

Our choices:
- **Replace, don't sanitise.** Stripping characters (the Rails way) turns `a b` and `ab` into the same id, so the result can match another request's id and still isn't what the client sent. Replacing gives a clean, unique id.
- **Log what was replaced, at info.** The line holds the new id and the original value, so "what did the client actually send?" has an answer in the logs. pino writes it JSON-escaped, so quotes and control characters can't break the line. The 200-character cut keeps a hostile 8 KB header from bloating the log.
- **The rule is wide enough for real ids.** 200 characters and `+ / =` (from Heroku) let base64 ids through. `. : _ @` let ids such as `web:abc.1` through. UUIDs, ULIDs, nginx's `$request_id` and Cloudflare's `CF-Ray` all pass. Spaces, quotes, commas and anything outside ASCII don't. Two `X-Request-Id` headers are joined by Node into `a, b`, which fails the check.
- **Don't reject the request.** The id only helps with debugging, so a bad one shouldn't make a real request fail.
- **UUIDs for generated ids.** They're unique across restarts and services. Fastify's counter restarts at `req-1` on every start, so ids from two runs would collide in the logs.
- **One name everywhere: `requestId`.** `requestIdLogLabel: 'requestId'` renames Fastify's `reqId`, so the log field and the error-body member match. Searching the logs for `"requestId":"abc-123"` then finds the same text a user copied from an error body. It's one option, and doing it before any logs exist costs nothing; renaming later would break saved log searches.

*Alternative:* `requestIdHeader: 'x-request-id'`. One option, but it trusts any value. Rejected for that reason.

### 2. The request id in error bodies

`sendProblem` adds `requestId: reply.request.id` to every problem body. RFC 9457 allows extension members next to the standard fields, and clients that don't know a member must ignore it, so the change is additive.

- The header is the standard place for the id, and programs read it from there. People see bodies, not headers: an error page, a screenshot, a copied JSON response. The body copy lets them quote the id without opening dev tools.
- Common practice: ASP.NET Core adds a `traceId` member to every problem body by default ([DefaultProblemDetailsWriter](https://github.com/dotnet/aspnetcore/blob/main/src/Http/Http.Extensions/src/DefaultProblemDetailsWriter.cs)). Stripe's error objects carry `request_log_url`, a link to that request's log ([Stripe: Errors](https://docs.stripe.com/api/errors)).
- Named `requestId`, not `traceId`: in OpenTelemetry a trace id is a 32-hex W3C id, which this isn't. If tracing arrives later, `traceId` can be added next to it.
- Success bodies don't get it: they're the posts contract, and the header already covers programs.

### 3. Configuration: one function, every error at once

`config.ts` replaces `readServerConfig` with `readConfig(env)`, returning either `{ ok: true, config: { mode, port, host, logLevel } }` or `{ ok: false, errors: string[] }`, one message per bad variable (for example `PORT must be an integer from 0 to 65535, got "abc".`). Rules are in the `api-lifecycle` spec. Empty values count as unset, as today. `PORT` must match `^\d+$` before it's converted: `Number()` alone turns ` ` into 0 (a random port, the very mistake the empty-value rule prevents) and accepts `1e3`, `0x50`, `3000.0` and `+80`. A `HOST` of only spaces is rejected. `PORT=0` stays allowed: with strict parsing nobody sets it by accident, and the process tests use it.

`server.ts` calls it first. On errors it writes `Invalid configuration:` plus one line per error to standard error and exits with code 1, before the app or logger exist.

- Hand-written, because there are four variables and the messages are the point. *Alternatives:* `env-schema` or `@fastify/env` (new dependency, Ajv-style messages like `must be integer`), Zod (new dependency), or TypeBox's `Value` (already installed, but its messages and default handling need as much code as the hand-written version). Revisit when there are about ten variables.
- A result instead of a throw, so all errors can be reported in one run instead of fixing them one restart at a time.
- Plain text on standard error rather than a JSON log line: the logger's format depends on `NODE_ENV`, which may be the bad variable, and the reader is a person looking at a failed deploy.
- Production has no defaults for `PORT` and `HOST`. Falling back to `127.0.0.1:3000` on the host would start a server nothing can reach. Development keeps the defaults so `npm run dev` just works.

### 4. Logger options per mode

`logging.ts` exports `loggerOptions(mode, level)`, passed to `buildApp({ logger })`:
- `level` from `LOG_LEVEL`, `info` by default in every mode.
- `redact: { paths, censor: '[Redacted]' }` with `headers["authorization"]`, `headers["cookie"]`, `headers["set-cookie"]` and the same three under `*.headers`. pino paths are exact and case-sensitive, so this covers Fastify's lower-case header objects at the top level or one level down, not every shape (see Risks).
- In development only, `transport: { target: 'pino-pretty' }`, with the time shown as `HH:MM:ss` and `pid` and `hostname` hidden.

Production and test write pino's default JSON lines to standard output.

- Redaction is defence in depth: Fastify's default serializers don't log headers today, but a debug line like `request.log.info({ headers: request.headers })` would. pino censors the listed paths before writing, at any level.
- *Why pino-pretty:* the pino team's own formatter, and Fastify's documented way to get readable logs. It's a devDependency, loaded only when the mode is development, so production never loads it. Note that a production-only install (`npm ci --omit=dev`) can't start the API yet anyway: `npm start` runs through `tsx`, also a devDependency. Compiling to `dist/` belongs to the deployment change (backlog, CD). *Alternatives:* a hand-written formatter (no dependency, but our code to maintain for colours, levels and nested errors), or JSON in development too, piped through `jq` by hand. Approved by the owner.
- A pino transport runs in a worker thread, so formatting doesn't slow the request path in development.

**Log levels.** `LOG_LEVEL` takes pino's level names: `trace`, `debug`, `info`, `warn`, `error`, `fatal` and `silent`. They're matched in any letter case and kept in lower case. Common practice for an HTTP service:
- `info` for normal events: a request came in and completed, the server started or stopped. This is the production default almost everywhere, and the right one here.
- `warn` for something the operator should look at but the service survived; `error` for a failed request (the 500 log line); `fatal` for "the process can't continue". Problems caused by the client (a 4xx, a replaced request id) are logged at `info`: anyone on the internet can trigger them, so at `warn` they'd bury real warnings and let a stranger flood that level.
- `debug` and `trace` for detail you switch on while chasing a bug, then off again. Our code has no such lines yet.
- The level is configuration, so it comes from the environment ([The Twelve-Factor App: Config](https://12factor.net/config)), and the same build runs at any level. Development defaults to `info` too, so what you see locally matches production. Run `LOG_LEVEL=debug npm run dev -w api` for more.
- An unknown value stops startup like any other bad variable. OpenTelemetry's SDKs instead warn and ignore a bad setting ([OTel SDK configuration](https://opentelemetry.io/docs/specs/otel/configuration/sdk-environment-variables/)), because a tracing library must never crash the app that hosts it. Here the API is the app, and a typo like `LOG_LEVEL=wran` should fail loudly at deploy time, not silently log at the wrong level.

### 5. Shutdown: our 503, our deadline

**503 as problem+json.** `buildApp` sets `return503OnClosing: false` and adds a `preClose` hook that sets a `closing` flag, plus an `onRequest` hook (after the request-id hook) that, when the flag is set, sends `sendProblem(reply, 503, 'The server is shutting down.')` (Fastify itself adds `Connection: close` while closing). Fastify's own 503 bypasses our error handling, which would break the `api-errors` rule that every error is problem+json.

**Signals.** `shutdown.ts` exports `handleShutdown(app, { signals, exit, timeoutMs = 10_000 })`, where `signals` is anything with `on` (the real `process` in `server.ts`, an `EventEmitter` in tests) and `exit` is `process.exit` or a test spy. On the first SIGTERM or SIGINT it logs `shutting down` with the signal, starts the deadline timer, awaits `app.close()`, clears the timer, logs `shut down` and calls `exit(0)`. If the timer fires first it logs `shutdown timed out` at error level and calls `exit(1)`. A second signal calls `exit(1)` at once (pressing Ctrl+C twice in development).

- `exit` is called explicitly instead of letting the event loop drain, so a stray timer or socket can't keep a "stopped" process alive. In production pino writes to stdout synchronously, and pino's transport flushes on exit in development, so the last lines are kept.
- 10 seconds: requests here take milliseconds, and systemd waits 90 seconds before SIGKILL by default. A constant, not a variable, until a slow endpoint needs more.
- Injecting `signals` and `exit` lets in-process tests cover in-flight requests, the 503 and the deadline with a short `timeoutMs`, using a slow route added only in the test app.

**Draining keep-alive connections.** `app.close()` closes only connections that are idle at that moment. A connection that was busy answers its request with keep-alive and then sits idle until the keep-alive timeout (72 seconds in Fastify), so close() would wait that long. While closing, an `onResponse` hook calls `server.closeIdleConnections()` on the next tick, the same approach as Go's `Server.Shutdown`. A busy connection with another request already queued isn't idle, so that request still gets the 503. Fastify itself adds `Connection: close` to every response while closing.

**Listen failure.** `server.ts` wraps `app.listen` and on rejection logs `could not listen` with the error at error level and calls `exit(1)`. Fastify's error message for a taken port includes `EADDRINUSE`.

### 6. Bounded output for bad requests

Validation keeps Ajv's `allErrors`, so a client fixing a form sees every missing field at once. But the number of unknown fields is the client's choice: 10 000 of them in a 119 KB request produced a 539 KB response and a 2.6 MB log line. Two limits:

- `errors` holds at most 20 entries, and `detail` says the total (`The body has 10000 invalid fields; the first 20 are listed.`). 20 is far above what a real form needs.
- A 4xx is logged as `{ status, path, code, invalidFields }`: no `err`, so no stack trace and no Ajv array. A 4xx is a normal event caused by the client, so the line says what happened and stays small. A 5xx keeps the full `err`, because that's the bug to fix.

Ajv still checks every field, but that work is bounded by Fastify's 1 MiB body limit and takes milliseconds. *Alternative:* `maxProperties` in the body schema. It would stop the work earlier, but the error then says "too many properties" instead of naming the unknown field, and the cap above already bounds the output.

### 7. Query strings stay out of logs

Fastify's default `req` serializer logs `url` with its query string. `loggerOptions` replaces it with one that logs the same fields but `url: pathOf(request.url)`, the rule `instance` already uses. Query values (tokens, emails, search terms) never reach the logs. If a query parameter ever needs logging, a route logs it on purpose.

### 8. Errors that don't come from the request

The error handler and the logging paths are the boundary between internals and the client, so they assume nothing about an error:

- **Details come from a fixed map, never from the error.** An error's `statusCode` says how to answer, not that its message is safe, and its `code` can be borrowed too: `{ statusCode: 400, code: 'FST_ERR_CTP_INVALID_JSON_BODY', message: 'secret' }` is easy to throw. So a map from Fastify's client-error codes to fixed texts (copies of Fastify's own messages) chooses the `detail`; `error.message` never reaches a 4xx body. Anything else gets `The request could not be processed.`; the log line keeps its `code`, and the message is dropped.
- **One rejection log line for every 4xx path.** `logRejected(request, status, details)` is called from `onError`, the not-found handler and `frameworkErrorHandler`, which never reach `onError`. Routes answer their own 4xx (a missing post, a taken slug) with `sendRejectedProblem`, which logs and then sends. `sendProblem` itself doesn't log, or validation errors, which `onError` already logged, would get two lines.
- **Framework errors are mapped by code.** `FST_ERR_BAD_URL` gets 400 `The request URL is malformed.`, `FST_ERR_MAX_PARAM_LENGTH` 414 `The request URL is too long.`, another 4xx the generic detail. A 5xx (an async route constraint failing) keeps its status, gets the generic 500 detail and an error-level line with the full error.
- **Field names are cut to 200 characters** in `errors`, after de-duplicating by the full name, so two long names that share a prefix still count as two fields. With the 20-entry cap, a validation response stays a few kilobytes whatever the client sends. A malformed URL gets the fixed detail `The request URL is malformed.`: Fastify's own message quotes the raw URL, query string included.
- **The `req` serializer never throws.** pino applies it to any logged property named `req`, not only Fastify's request. It keeps each field only when it has the right type, and if reading the object throws at all (a getter, a proxy) it logs `{}` instead. A throwing serializer would turn a log call into a 500.
- **An empty `X-Request-Id` counts as absent**, so it's replaced without a log line.
- **Raw parser errors stay Node's.** Malformed HTTP or oversized headers are answered by Node's HTTP parser before a request exists (`{"error":"Bad Request",…}` with no id). Replacing them means writing raw bytes to the socket from `clientError`, which isn't worth it; the specs name the exception.

### 9. Process-level tests

`api/src/server.test.ts` starts `src/server.ts` with `tsx` as a child process, with an explicit minimal environment (`PATH` plus the variables under test, since Vitest sets `NODE_ENV=test` for itself). It waits for the "Server listening" line to learn the port. These tests cover what in-process tests can't: exit codes, standard error, the log format per mode, and the real signal wiring. They're slower (about a second each), so only a few: bad config, production JSON, development format, idle SIGTERM and port in use.

## Risks / Trade-offs

- [Redaction only covers the listed paths.] A header logged under another key, or a token inside an error message or a URL, isn't censored. → The paths cover the usual shapes, and the spec scenarios lock them. Query strings are kept out of logs by the `req` serializer (decision 7).
- [A client can choose any valid id, including one another request used.] → Ids are for grouping logs only, never for decisions.
- [Redaction is path-based.] Mixed-case names (`Authorization` as an object key) or headers nested two levels deep aren't censored. → Fastify's header objects use lower-case names, and the spec names the covered shapes. An outbound HTTP client gets its own header sanitiser when one is added.
- [Validation errors are mapped twice.] `onError` and the error handler each build the field list, so a near-1 MiB body with ~100 000 unknown fields is scanned twice. → Milliseconds today; compute one bounded summary before public exposure (backlog).
- [The replaced value is logged as sent.] In production it's JSON-escaped. In development, pino-pretty prints it as text, so a crafted value could put terminal escape codes on your own screen. → Development only, and the value is capped at 200 characters.
- [Child-process tests are slower and can be flaky.] → Few of them, random ports (`PORT=0` or a port the test just freed), and a timeout on every wait.
- [The dev transport runs in a worker thread.] If the process is killed hard, the last lines may be lost. → Development only.
- [`NODE_ENV=production` is now required on the host.] Forgetting it gives development mode, which logs readable lines instead of JSON. → The host has no deploy yet; the README says what production needs. CD (backlog) will set it, together with a compiled build.

## Migration Plan

Nothing is deployed, so there's nothing to migrate. Local `npm run dev` keeps working with no variables set. Rollback is reverting the merge commit.
