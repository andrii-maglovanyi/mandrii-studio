# Design

## Context

Validation already works (see `openspec/specs/posts` "Post field rules" and `api-errors`). Today `api/src/posts/routes.ts` holds JSON Schema objects (`as const`) plus hand-written `NewPost`, `PostChanges` and `IdParams` types. `buildApp` sets Ajv to `removeAdditional: false`, `coerceTypes: false`, `allErrors: true`. A single `setErrorHandler` in `api/src/problem.ts` both logs 500s and builds every error body. 404s come from `setNotFoundHandler`, and bad URL escapes from the `frameworkErrors` option. See proposal.md for why this change exists.

## Goals / Non-Goals

**Goals:**
- One definition per schema gives validation, handler types and (later) OpenAPI.
- Logging and response building each live in one place.
- Tests lock the two contract guarantees: problem bodies carry `instance`, and unlisted fields never leave the server.

**Non-Goals:**
- No change to any field rule, status code or error message.
- No OpenAPI generation yet.

## How the pieces fit (the concepts this change teaches)

**Validation runs before the handler.** Fastify compiles each route's `schema.body`, `schema.params` and `schema.querystring` with Ajv when the route is registered. For each request it parses the body, validates it in the `preValidation` → validation step, and calls the handler only if validation passes. On failure it doesn't call the handler at all. It creates an error with `statusCode: 400`, `validation` (Ajv's error list) and `validationContext` (`"body"`, `"params"`…) and passes it to the error handler. Without a custom handler, Fastify replies `{"statusCode":400,"code":"FST_ERR_VALIDATION","error":"Bad Request","message":"body must have required property 'title'"}`. Ours turns it into problem+json with an `errors` list. So a handler can trust its input: `request.body.title` is a string of 1–200 characters by the time the handler runs.

**`setErrorHandler` decides, `onError` watches.** When a handler throws, Fastify runs the `onError` hooks first and then `setErrorHandler` (Fastify's Hooks reference: "executed before the Custom Error Handler"). `onError` sees the error but not the outcome: the reply isn't built yet, so `reply.statusCode` is still the default 200. It can't change the response either (calling `reply.send` there throws). `setErrorHandler` is where the status is decided: it reads the error and calls `reply.code(...)`. An error's own `statusCode` (400 for validation, 413 for a large body) is only a suggestion the handler may follow or override; a plain `Error` has none and becomes 500. Because the hook runs before that decision, both call one function, `statusFor(error)`, so what is logged and what is sent can't drift apart. That makes `onError` the right place for logging: it can't change what the client sees, and the error handler stays a pure "error in, response out" mapping. Note: `onError` doesn't run for the not-found handler or `frameworkErrors`, because nothing is thrown there. Both only produce 4xx, and Fastify's "request completed" log line records their status.

**The response schema decides what leaves the server.** With `schema.response`, Fastify serialises the reply with `fast-json-stringify`, which writes only the properties the schema lists. A field the store adds later (a password hash, an internal note, a `deletedAt`) is dropped instead of leaked. Without a response schema, Fastify falls back to `JSON.stringify` and sends every property. That's why add-posts-api removed `const` from response schemas: the serialiser writes what the schema says, so the schema must describe the data, not overwrite it.

**One error format.** A client needs one code path for failures: read `status`, show `detail`, show the `errors` list when present. If 404s, validation errors and framework errors each had their own shape, every client would need a branch per source. RFC 9457 is the standard shape. `instance` says which request failed, which helps when a user sends you a screenshot of an error.

**400 vs 422.** 400 Bad Request means the server won't process the request because of a client error. 422 Unprocessable Content (RFC 9110) means the syntax is fine but the content breaks the rules. Some APIs (GitHub) split them: 400 for unparseable JSON, 422 for failed field rules. We keep 400 for both. It's Fastify's default, the spec already says 400, and a client handles both the same way. The split would add a distinction no client of ours acts on.

## Decisions

### 1. TypeBox with the Fastify type provider

Schemas move to `api/src/posts/schemas.ts` and are built with `Type` from `typebox`. Routes register through `FastifyPluginCallbackTypebox` from `@fastify/type-provider-typebox`, so `request.body` and `request.params` are typed from the schemas. The hand-written `NewPost` (HTTP), `PostChanges` and `IdParams` types in `routes.ts` are removed.

- Every object schema sets `additionalProperties: false` explicitly; TypeBox doesn't add it.
- The PATCH body is `Type.Partial(NewPostBody, { minProperties: 1, additionalProperties: false })`, derived from the create body, so a field rule changes in one place.
- Field patterns and limits are copied unchanged. The readable `pattern` messages in `problem.ts` stay keyed by field name.
- Fastify still validates with its own Ajv and our Ajv options. The provider only supplies types, so the `errors` mapping doesn't change.
- The store keeps its own `Post` and `NewPost` types. The storage boundary shouldn't depend on HTTP schemas. Typecheck proves the two fit, because the handler passes `request.body` to `store.create`.

*Alternatives:* json-schema-to-ts (types only, no OpenAPI path, slower deep inference) and Zod (replaces Ajv and fast-json-stringify, so our error mapping would change). Discussed with the owner and set aside.

### 2. Unknown fields are rejected, not stripped

`additionalProperties: false` with `removeAdditional: false` returns 400 naming the field. Stripping (`removeAdditional: true`) would drop unknown fields and accept the rest.

- Stripping hides mistakes: a typo like `titel` is silently ignored, so the post saves without the change and the client is never told. An attempt to set `status` or `id` vanishes without a trace.
- Rejecting tells the client immediately and names the field.
- Stripping suits public APIs with many independent clients, where a newer client may send fields an older server doesn't know (Postel's principle). This API has one client, owned by the same person, deployed together.

If a public, versioned API appears later, revisit per endpoint.

### 3. `instance` is the request path

`sendProblem` takes the request and sets `instance` to the path without the query string. Query strings can hold tokens, and the path is enough to identify the failing request. For a malformed escape the path is the raw, undecoded URL, which is what the client sent. JSON encoding keeps it safe in the body.

*Alternative:* a request id (`urn:uuid:…`) that also appears in the log. It links an error to its log line, but needs request-id handling decided first. Left for later.

### 4. Logging in `onError`

`problem.ts` exports `statusFor(error)`: 400 for a validation error, the error's `statusCode` when it is 4xx, otherwise 500. `setErrorHandler` sends that status. `registerProblemHandlers` adds an `onError` hook that logs every error it sees with `status: statusFor(error)` and the request path (without query): 5xx at error level with the real error, 4xx at info level. `setErrorHandler` no longer logs. The hook can't read the reply's status, because it runs before the error handler sets it (checked with a probe on Fastify 5.12.9: `reply.statusCode` was 200 inside the hook for a request that ended as 500).

Tests capture logs by passing a writable stream through `buildApp({ logger: { level: 'info', stream } })` and parsing each JSON line. A sync test checks that the logged `status` equals the response status for a 500 and a 400. Tests that pass before the move are proven able to fail by breaking the code (removing the log call, logging 4xx at error level, giving the hook its own status rule).

### 5. The no-leak test uses a real store wrapper

The test wraps the in-memory store so every post it returns carries an extra `internalNote` field. It then checks create, list, get and patch responses. No mock assertions are needed; the real store and the real serialiser run.

### 6. Deliberate breaks are a demo, not code

Throwing inside a handler and sending an extra field are done against `npm run dev -w api` with a temporary local edit, then reverted. The observed response and log line go in the PR description. A throwing route already exists in `problem.test.ts` for the automated check.

## Risks / Trade-offs

- [TypeBox 1.x is recent and renamed from `@sinclair/typebox`; older guides use the old imports] → Import only from `typebox` and the provider; pin via the lockfile.
- [The refactor could quietly loosen a rule] → The existing 62 tests must pass with no assertion changes, and one schema break per route is re-run to show each is still caught.
- [`onError` timing could differ from the docs] → The logging tests run the real hook, and a break-check proves they catch a missing or doubled log entry.
- [`instance` echoes the client's path] → It's JSON-encoded, and the query string is left out.
