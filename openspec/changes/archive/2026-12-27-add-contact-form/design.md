# Design

## Context

See proposal.md for why. Current state on `main` (3d2c799):

- `contact_messages` (migration 0004) has `id` (UUIDv7), `name` (1–100, visible), `email` (≤ 254, stored as typed), `message` (1–5000, visible), `created_at`, `delete_after` (default 4320 hours later), `emailed_at` and `telegram_sent_at` (NULL until sent), plus a partial index on unsent messages. Nothing reads or writes it.
- `buildApp({ store, logger })` registers the routes. `server.ts` builds the pool and the app, calls `closeDatabaseOnClose(app, db)` (an `onClose` hook on the root instance), and sets up graceful shutdown with a 10 s deadline. On that deadline the process logs and exits 1.
- The API pool waits at most 3 s for a connection, cancels a statement after 5 s on the server, and gives up on a silent connection after 6 s.
- `config.ts` reads every variable at once and reports all problems together. Production has no defaults. An unset `NODE_ENV` means development.
- `problem.ts` turns validation errors into problem+json with `errors[{field, message}]`. `sendRejectedProblem` logs one short line for a 4xx and accepts a field list.
- `logging.ts` redacts credential headers on requests and Postgres error details. Fastify doesn't log request bodies.
- Node 26 has `fetch` and `AbortSignal.timeout`. Vitest's default test timeout is 5 s.

External behaviour this design relies on, checked on 27 Dec 2026:

- **Turnstile siteverify** ([docs](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)): `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` with JSON `secret`, `response`, optional `remoteip` and `idempotency_key`. The answer is JSON with `success` and `error-codes`. The error codes split into the token's problems (`missing-input-response`, `invalid-input-response`, `timeout-or-duplicate`) and the caller's or Cloudflare's (`missing-input-secret`, `invalid-input-secret`, `bad-request`, `internal-error`). Tokens are at most 2048 characters, valid for 300 s and single use. The client widget alone protects nothing.
- **Turnstile test secrets** ([docs](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)): `1x0000000000000000000000000000000AA` always passes, `2x0000000000000000000000000000000AA` always fails, and `3x0000000000000000000000000000000AA` reports a spent token. The free plan has unlimited verifications ([plans](https://developers.cloudflare.com/turnstile/plans/)).
- **Resend** ([send email](https://resend.com/docs/api-reference/emails/send-email), [idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)): `POST https://api.resend.com/emails` with a bearer key. A success answer holds the email's `id`. `reply_to` takes a string or an array. An `Idempotency-Key` header (≤ 256 characters) makes a repeat within 24 hours a no-op, and only within those 24 hours. The free plan has 3,000 emails a month and 100 a day ([pricing](https://resend.com/pricing)).
- **Telegram Bot API** ([making requests](https://core.telegram.org/bots/api#making-requests)): `POST https://api.telegram.org/bot<token>/sendMessage` with `chat_id` and `text` (1–4096 characters). Every answer is JSON with a boolean `ok`. Without `parse_mode` the text is shown as is. The bot token is part of the URL. Telegram has no idempotency key.
- **`@fastify/rate-limit` 11.3.1**: Fastify's official plugin, MIT. In-memory store by default, bounded, per-route limits with `global: false`, a window that starts with a client's first request, and `Retry-After` on 429.
- **Fastify `onClose` order** ([hooks](https://fastify.dev/docs/latest/Reference/Hooks/#onclose)): hooks of one instance run in reverse order of registration, and a child plugin's hooks run before its parent's. Relying on where a hook happens to be registered is fragile, so decision 4 avoids it.

## Goals / Non-Goals

**Goals:**
- Never lose a stored message because a notification failed, and never notify for a message that wasn't stored.
- Spam is stopped before it reaches the database or the owner's inbox, and before it can use up Resend's 100-a-day limit.
- No production start with a test secret, and no secret in any log line.
- Tests run with no network and no real keys, and each finishes well inside Vitest's 5 s.

**Non-Goals:**
- Anything in the proposal's out-of-scope list.
- A queue or outbox. The plan brings an outbox in C39. This change records which notification failed, so a retry job (next change) can find them by the existing partial index.

## Decisions

### 1. One request, in this order

1. **Rate limit** (`onRequest`, before the body is parsed), so a flood costs almost nothing.
2. **Schema validation**: the field rules, as TypeBox schemas like the posts routes. Unknown fields are rejected.
3. **Honeypot**: a non-empty `referenceCode` gets the same 202 and nothing else happens. A bot learns nothing from the answer.
4. **Turnstile** (decision 3).
5. **Store**: one `INSERT`, committed. A database error is a 500 like everywhere else.
6. **Respond 202** with no body.
7. **Notify** (decision 4).

Validation runs before Turnstile so a malformed request doesn't spend a token or a Cloudflare call.

202 is "accepted, processing not complete" ([RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html), §15.3.3), which matches a stored message whose notifications haven't happened yet. 201 would also be allowed (a `Location` header is optional), but it says the work is done, and visitors couldn't read the message back anyway.

### 2. Email rule and honeypot

The email pattern is the one browsers use for `<input type="email">` ([HTML standard](https://html.spec.whatwg.org/multipage/input.html#valid-e-mail-address)), so the web form and the API agree. Two additions make it safer as a `reply_to`: the domain needs a dot, and the local part can't start or end with a dot or hold `..`. It allows ASCII only, so international addresses are out for now. It rules out every character that could turn one address into a list or a header: whitespace, CR/LF, `,`, `;`, `<`, `>`, quotes and a second `@`. The length limit is 254, the same as the table's check.

The honeypot is `referenceCode`, a string of at most 200 characters. A field named `website` or `url` gets filled by browser and password-manager autofill, which would silently drop a real visitor's message. `referenceCode` matches no autofill category. The web form will hide it with CSS, `tabindex="-1"` and `autocomplete="off"`.

### 3. Turnstile client

`verifyTurnstile(token, remoteIp)` posts JSON to the configured URL with a timeout (5 s in production, injected in tests) and `redirect: 'error'`, and returns one of three results:

- `passed`: a 2xx JSON answer with `success: true`;
- `rejected`: `success: false` where every error code is one of the token's problems. The route answers 400 naming `turnstileToken`;
- `unavailable`: everything else. That covers a timeout, a network error, a non-2xx answer, a body that isn't JSON or has no boolean `success`, and an error code about the secret, the request or Cloudflare itself. The route answers 503. Any error code other than the token's own (about the secret, the request, or Cloudflare's `internal-error`) is logged at error level with the codes, because it can mean our configuration is wrong. The other failures (timeout, network, non-2xx, a malformed answer) are logged at warn level.

The response body is always read or cancelled, so the connection can be reused. `remoteip` is sent (Cloudflare uses it as a signal; it isn't stored). The client doesn't check `hostname` or `action` (proposal, out of scope).

Failing closed means that if Cloudflare is down or our secret is wrong, nobody can send a message. Failing open would let spam through exactly when nobody is watching. The error-level line makes a wrong secret visible at once.

### 4. Notifications and shutdown

The handler stores the message, sends the 202, then starts `notify(message)` without awaiting it in the request. The visitor's response isn't delayed. `notify` doesn't run from `onResponse`, because a visitor who disconnects early must not stop the notification.

`notify` runs the email and the Telegram send in parallel (`Promise.allSettled`). Each one:

1. calls its service with a timeout (5 s in production, injected in tests) and `redirect: 'error'`, then reads or cancels the response body;
2. counts it as sent only if the service confirms it. For Resend that is a 2xx JSON answer with a non-empty string `id`. For Telegram it is a 2xx JSON answer with `ok: true`;
3. if sent, runs `UPDATE contact_messages SET emailed_at = statement_timestamp() WHERE id = $1 AND emailed_at IS NULL` (or the Telegram column);
4. otherwise logs at warn `{ service: 'email' | 'telegram', outcome }` (`service` is also the field on Turnstile's lines). The outcome is `timeout`, `network`, `invalid-response` or `http-<status>`.

An unexpected error inside `notify` (for example, the timestamp update failing) is logged as `{ service, outcome: 'record-failed' }` with the Postgres error code only, then swallowed, so it can't crash the process.

**Draining before the pool closes.** `buildApp` returns the app with a `drainNotifications()` method. It resolves once every pending `notify` has settled, and the pending set is tracked as promises are added and removed. `createServerApp(config, db)` in `server-app.ts`, which `server.ts` calls, replaces `closeDatabaseOnClose(app, db)` with one root `onClose` hook that first awaits `drainNotifications()` and then destroys the pool. Because one hook does both in sequence, no registration order can close the pool under a notification. `closeDatabaseOnClose` takes the drain as an optional `before` step. Keeping the composition in `createServerApp` lets tests run exactly what `server.ts` runs, with only the service URLs and the logger swapped.

**The deadline.** The total time isn't bounded by one 5 s timeout. A request that arrived just before SIGTERM can spend up to 5 s on Turnstile, then wait for the database, then 5 s per notification, then wait for the timestamp update. So a notification may still be running when the 10 s shutdown deadline passes. Then shutdown exits 1, as it does for any slow request. The notification's time stays empty, and the retry job (next change) sends it later. Resend's idempotency key covers that retry if it comes within 24 hours. The spec promises exactly this, not that every notification finishes.

Why not await the notifications before responding: a slow Telegram would hold every visitor's request, and a failure would tempt a non-2xx answer for a message that is in fact stored. Why not a queue now: the plan's outbox (C39) is the general fix, and until then the empty `*_at` columns are the record of what to retry.

### 5. Email and Telegram content

- **Email**: `from` = `CONTACT_EMAIL_FROM`, `to` = `[CONTACT_EMAIL_TO]`, `reply_to` = `[visitor email]`, `subject` = `Contact form: <name>` with format characters (`\p{Cf}`, such as bidi overrides) removed and every run of line breaks and control characters replaced by a space, cut to 150 characters on a code point. The text body keeps the name as stored. `text` holds the name, email and message as stored. There is no `html`, so Markdown and any HTML in the message arrive as plain text. Header `Idempotency-Key: contact-message/<id>/email`.
- **Telegram**: `chat_id` = `TELEGRAM_CHAT_ID`, `text` = name, email and message, no `parse_mode`, `link_preview_options: { is_disabled: true }` so a link in spam doesn't preview. If the text is over 4096 characters, the message part is cut and ends with `… (full text in the email)`. The cut walks whole code points (`Array.from`) and stops once the JavaScript length of the result would pass 4096. That way it never splits a surrogate pair, and it stays within Telegram's limit whichever way Telegram counts.

### 6. Configuration

| Variable | Production | Development and test |
|---|---|---|
| `TURNSTILE_SECRET_KEY` | required; Cloudflare's three published test secrets are rejected | defaults to `1x0000000000000000000000000000000AA` (always passes) |
| `RESEND_API_KEY`, `CONTACT_EMAIL_FROM`, `CONTACT_EMAIL_TO` | required | optional: email is off unless all three are set |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | required | optional: Telegram is off unless both are set |

- Setting only part of a group outside production is an error naming the missing ones, because it's almost certainly a mistake.
- Every value is checked for whitespace and control characters, so a pasted line break can't end up in a URL or a header. `CONTACT_EMAIL_FROM` may have spaces in its `Name <address>` form only. `TELEGRAM_BOT_TOKEN` must have BotFather's shape (`digits:letters-digits-_-`), because `/`, `?`, `#` or `%` would change the request URL.
- `CONTACT_EMAIL_TO` must pass the email rule. `CONTACT_EMAIL_FROM` must be an address, alone or as `Name <address>`.
- Messages about these variables never quote a value.
- Whenever a test secret is in use, startup logs a warning that the contact form has no real human check.

An unset `NODE_ENV` already means development, so a production host that forgets `NODE_ENV=production` would start with the test secret and no notifications. The warning makes that visible in the first log lines. The deploy change must set `NODE_ENV=production` explicitly, and the backlog records that.

The service base URLs and the timeouts aren't configuration. `buildApp` takes them as options, with the real URLs and 5 s as defaults, so only tests change them.

### 7. Logging

Outbound calls never log a URL, a header, a response body or a raw error object. The Telegram token is in the URL and the Resend key is in a header, and fetch errors can carry either. They log only the controlled fields from decisions 3 and 4. Fastify doesn't log bodies, and validation lines carry field names only. A database error on insert goes through the existing redaction of `err.detail`, which is where Postgres would put row values.

Tests send recognisable values (name, email, message, token, API key, bot token) through each failure path and assert no log line contains any of them.

### 8. Rate limit

`@fastify/rate-limit` registered with `global: false` and a route config of 5 requests per 15 minutes on `POST /contact`, keyed by `request.ip`. Its 429 goes through our problem+json builder with the plugin's `Retry-After` header kept. The window starts with a client's first counted request and resets when it ends: a fixed window per client, not a sliding one. 5 per 15 minutes is generous for a person (a second try after a typo) and caps one address at 480 messages a day. That is still above Resend's 100, so Turnstile remains the main defence. The limit only slows a single address down.

Behind a proxy, `request.ip` is the proxy's address until `trustProxy` is set. Every visitor would then share one limit. The deploy change must set `trustProxy` to the proxy's address before the form is exposed. The README and the backlog say so. Locally and in tests `request.ip` is the real client.

The memory store is per process and resets on restart. That's fine on one VPS. `inject()` uses `127.0.0.1` unless `remoteAddress` is passed, which is how tests use two addresses.

Alternative: a hand-written fixed window. Rejected: memory growth, window edges and headers are already solved in the plugin, and abuse protection is the wrong place for new code.

### 9. Tests

- **A stand-in HTTP server** in `api/src/testing/fake-services.ts` runs on `127.0.0.1` with a random port. It serves siteverify, `/emails` and `/bot<token>/sendMessage`. Each test sets what it answers: a success, a rejection, any status, a body that isn't JSON, or never answering. It records the requests it got. `buildApp` gets its base URLs. These are real HTTP calls through the real `fetch` code, with no `fetch` mock.
- **Clean teardown.** The fake server tracks its sockets and destroys them on close, so a deliberately hanging request can't keep a test file open.
- **Timeouts** are injected (about 100 ms), so hanging-service tests finish quickly. One test per client checks that the default is 5000 ms.
- **The development default** test checks that the published always-pass secret was selected and sent to the fake siteverify. It never calls Cloudflare.
- **Rate limit** uses `inject({ remoteAddress })` for two clients, and a short `timeWindow` through a `buildApp` option for the window test (the production default is 15 minutes).
- **Notifications** are awaited through `drainNotifications()`, never by sleeping.
- **Shutdown** reuses the existing `shutdown.test.ts` setup:
  - a notification that answers after 1 s records its time, logs no closed-pool error, and exits 0;
  - a notification that never answers, with a short shutdown deadline, exits 1 and leaves its time empty.

## Risks / Trade-offs

- **A notification can be lost** if the process dies, or the shutdown deadline passes, between commit and send. The message is stored and its `*_at` stays empty, so the next change's retry job sends it later.
- **Duplicates are possible on a retry** → Telegram has no idempotency key, and Resend's key lasts 24 hours. A retry after a send that actually succeeded, but whose confirmation was lost, can repeat the notification (Telegram always, email after 24 hours). A duplicate notification is better than a missed one.
- **Fail closed on Turnstile outages or a wrong secret** → nobody can send a message until it's fixed. The visitor gets 503, and a wrong secret logs at error level.
- **All visitors share one rate limit until `trustProxy` is set** → recorded for the deploy change, which must set it before exposing the form.
- **A host without `NODE_ENV=production` runs with the test secret and no notifications** → a startup warning, and the deploy change sets the mode explicitly.
- **ASCII-only email addresses** → international addresses are rejected for now. Rare for a contact form, and recorded in the backlog.
- **5 per 15 minutes still allows more than Resend's 100 a day from many addresses** → Turnstile is the real gate. Beyond that the email simply fails (and is logged), and the message is still stored.
- **New dependency** → maintained by the Fastify team, Dependabot watches it, and `npm audit` runs in CI.
