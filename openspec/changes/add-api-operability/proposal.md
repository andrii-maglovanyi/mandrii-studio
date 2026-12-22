# Proposal

## Why

The API can serve requests but isn't ready to run unattended on a host. Log lines from one request can't be tied together. A bad environment variable crashes with a stack trace instead of a clear message. A deploy or restart can cut off requests that are still running, and there's no defined log format for production. These need fixing before the API goes on the production host. Request ids also have to exist before other services (links, publisher) call the API, so one id can follow a request across them.

## What Changes

- Every response carries an `X-Request-Id` header, and every log line written while handling that request carries the same id. If the client sends a valid `X-Request-Id`, the API reuses it. An invalid one is replaced with a new id.
- Configuration is read and checked before anything starts. A missing or invalid variable (`PORT`, `HOST`, `NODE_ENV`) makes the process exit with code 1 and a message naming each bad variable. It never starts half-configured. A failed listen (for example, the port is taken) also exits with code 1.
- `NODE_ENV` picks the mode: `development` (the default), `production` or `test`. In production, `PORT` and `HOST` have no defaults and must be set.
- On SIGTERM or SIGINT, the API stops accepting connections and lets requests in flight finish. A request that arrives on an open connection during shutdown gets 503 problem+json. Then the process exits with code 0. If requests haven't finished within 10 seconds, it exits with code 1. A second signal exits at once.
- Logs are one JSON object per line in production and readable, coloured lines in development. The values of `Authorization`, `Cookie` and `Set-Cookie` headers never appear in logs, even if code logs headers.

## Capabilities

### New Capabilities
- `api-logging`: request ids (header and log correlation), log format per mode, and censoring of credential headers.
- `api-lifecycle`: checking configuration at startup, and graceful shutdown on a signal.

### Modified Capabilities
None. The 503 during shutdown follows the existing `api-errors` rule that every error is problem+json, so that spec needs no change.

## Out of scope

- Metrics, tracing (OpenTelemetry, W3C `traceparent`) and Docker.
- Request ids inside problem+json bodies. The header is enough for now.
- Shipping logs anywhere, log rotation, and a `LOG_LEVEL` setting (the level stays `info`).
- Stripping query strings from logged URLs (see design, Risks).
- A readiness endpoint separate from `/health`.

## Impact

- `api/src/config.ts`, `api/src/server.ts`, `api/src/app.ts`, `api/src/problem.ts`, new `api/src/logging.ts`, `api/src/request-id.ts` and `api/src/shutdown.ts`, with their tests, and `api/README.md`.
- Builds on add-post-validation (`statusFor` and the `onError` hook in `problem.ts`). Apply starts only after that branch is merged and this one is rebased on `main`.
- New devDependency, **needs approval**: `pino-pretty` 13.2.0 (MIT, maintained by the pino team), for readable development logs. It's loaded only in development, so production never needs it. Alternative: a small hand-written formatter (no dependency, but code to maintain and fewer features), or plain JSON in development too.
- Behaviour clients can see: a new `X-Request-Id` response header (additive). Operators will see that production now requires `NODE_ENV=production`, `PORT` and `HOST`.
