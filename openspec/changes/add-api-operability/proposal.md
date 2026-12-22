# Proposal

## Why

The API can serve requests but isn't ready to run unattended on a host. Log lines from one request can't be tied together. A bad environment variable crashes with a stack trace instead of a clear message. A deploy or restart can cut off requests that are still running, and there's no defined log format for production. These need fixing before the API goes on the production host. Request ids also have to exist before other services (links, publisher) call the API, so one id can follow a request across them.

## What Changes

- Every response carries an `X-Request-Id` header, and every log line written while handling that request carries the same id. If the client sends a valid `X-Request-Id`, the API reuses it. An invalid one is replaced with a new id, and the value the client sent is logged at info so it isn't lost. Error bodies carry the same id as `requestId`.
- Configuration is read and checked before anything starts. A missing or invalid variable (`PORT`, `HOST`, `NODE_ENV`, `LOG_LEVEL`) makes the process exit with code 1 and a message naming each bad variable. It never starts half-configured. A failed listen (for example, the port is taken) also exits with code 1.
- `NODE_ENV` picks the mode: `development` (the default), `production` or `test`. In production, `PORT` and `HOST` have no defaults and must be set.
- On SIGTERM or SIGINT, the API stops accepting connections and lets requests in flight finish. A request that arrives on an open connection during shutdown gets 503 problem+json. Then the process exits with code 0. If requests haven't finished within 10 seconds, it exits with code 1. A second signal exits at once.
- Logs are one JSON object per line in production and readable, coloured lines in development. The values of `Authorization`, `Cookie` and `Set-Cookie` headers never appear in logs, even if code logs headers.
- `LOG_LEVEL` sets how much is logged (`info` by default, in every mode).
- Bad requests produce bounded output: the `errors` list holds at most 20 entries, and a 4xx is logged as one short line without a stack trace. Logged URLs leave out the query string.
- `PORT` must be plain digits and `HOST` can't be blank, so a stray space can't start the server on a random port.

## Capabilities

### New Capabilities
- `api-logging`: request ids (header and log correlation), log format per mode, and censoring of credential headers.
- `api-lifecycle`: checking configuration at startup, and graceful shutdown on a signal.

### Modified Capabilities
- `api-errors`: every problem body gains a `requestId` member, and the `errors` list is capped at 20 entries. The 503 during shutdown already falls under the existing rule that every error is problem+json.

## Out of scope

- Metrics, tracing (OpenTelemetry, W3C `traceparent`) and Docker.
- Shipping logs anywhere, log rotation, and changing the log level while the process runs.
- A readiness endpoint separate from `/health`.

## Impact

- `api/src/config.ts`, `api/src/server.ts`, `api/src/app.ts`, `api/src/problem.ts` (`requestId` in bodies), new `api/src/logging.ts`, `api/src/request-id.ts` and `api/src/shutdown.ts`, with their tests, and `api/README.md`.
- A production build (`dist/`). `npm start` runs through `tsx`, a devDependency, so a production-only install can't start yet; that's the deployment change.
- Builds on add-post-validation (merged in PR #13): `statusFor` and the `onError` hook in `problem.ts`.
- New devDependency (approved): `pino-pretty` 13.2.0 (MIT, maintained by the pino team), for readable development logs. It's loaded only in development, so production never needs it. Alternative: a small hand-written formatter (no dependency, but code to maintain and fewer features), or plain JSON in development too.
- Behaviour clients can see: a new `X-Request-Id` response header and a new `requestId` field in error bodies (both additive). Operators will see that production now requires `NODE_ENV=production`, `PORT` and `HOST`.
