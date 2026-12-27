# Design

## Context

See proposal.md for why. Current state on `main` (3d2c799):

- `contact_messages` (migration 0004) has `id` (UUIDv7), `name` (1–100, visible), `email` (≤ 254, stored as typed), `message` (1–5000, visible), `created_at`, `delete_after` (default 4320 hours later), `emailed_at` and `telegram_sent_at` (NULL until sent), plus a partial index on unsent messages. Nothing reads or writes it.
- `buildApp({ store, logger })` registers the routes. `server.ts` builds the pool, the app, `closeDatabaseOnClose` (an `onClose` hook) and graceful shutdown with a 10 s deadline.
- `config.ts` reads every variable at once and reports all problems together. Production has no defaults.
- `problem.ts` turns validation errors into problem+json with `errors[{field, message}]`. `sendRejectedProblem` logs one short line for a 4xx and accepts a field list.
- `logging.ts` redacts credential headers and Postgres error details. Fastify doesn't log request bodies.
- Node 26 has `fetch` and `AbortSignal.timeout`.

External behaviour this design relies on, checked on 27 Dec 2026:

- **Turnstile siteverify** ([docs](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)): `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` with JSON `secret`, `response`, optional `remoteip` and `idempotency_key`. The answer is JSON with `success` and `error-codes`. Tokens are at most 2048 characters, valid for 300 s and single use. The client widget alone protects nothing.
- **Turnstile test keys** ([docs](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)): the secret `1x0000000000000000000000000000000AA` always passes, and `2x…AA` always fails. The free plan has unlimited verifications ([plans](https://developers.cloudflare.com/turnstile/plans/)).
- **Resend** ([idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)): `POST https://api.resend.com/emails` with a bearer key. An `Idempotency-Key` header (≤ 256 characters) makes a repeat within 24 hours a no-op. The free plan has 3,000 emails a month and 100 a day ([pricing](https://resend.com/pricing)).
- **Telegram Bot API**: `POST https://api.telegram.org/bot<token>/sendMessage` with `chat_id` and `text` (at most 4096 characters). Without `parse_mode` the text is shown as is. Telegram has no idempotency key.
- **`@fastify/rate-limit` 11.3.1**: Fastify's official plugin, MIT. In-memory store by default, per-route limits with `global: false`, sets `Retry-After` on 429.

## Goals / Non-Goals

**Goals:**
- Never lose a stored message because a notification failed, and never notify for a message that wasn't stored.
- Spam is stopped before it reaches the database or the owner's inbox, and before it can use up Resend's 100-a-day limit.
- Tests run with no network and no real keys.

**Non-Goals:**
- Anything in the proposal's out-of-scope list.
- A queue or outbox. The plan brings an outbox in C39. This change records which notification failed, so a retry job (next change) can find them by the existing partial index.

## Decisions

### 1. One request, in this order

1. **Rate limit** (`onRequest`, before the body is parsed), so a flood costs almost nothing.
2. **Schema validation**: the field rules, as TypeBox schemas like the posts routes. Unknown fields are rejected.
3. **Honeypot**: a non-empty `website` gets the same 202 and nothing else happens. A bot learns nothing from the answer.
4. **Turnstile**: one siteverify call with a 5 s timeout. Rejected token: 400 naming `turnstileToken`. Timeout, network error or a non-200 answer: 503 (fail closed: without the check the form has no protection).
5. **Store**: one `INSERT`, committed. A database error is a 500 like everywhere else.
6. **Respond 202** with no body. 202 means "accepted for processing": the message is stored, the notifications haven't happened yet. 201 would need a `Location` to read the message back, and visitors can't.
7. **Notify**, after the response is sent (decision 4).

Validation runs before Turnstile so a malformed request doesn't spend a token or a Cloudflare call.

### 2. Rate limit

`@fastify/rate-limit` registered with `global: false` and a route config of 5 requests per 15 minutes on `POST /contact`, keyed by `request.ip`. Its 429 goes through our problem+json builder with the plugin's `Retry-After` header kept. 5 per 15 minutes is generous for a person (a second try after a typo) and caps one address at 480 messages a day. That is still above Resend's 100, so Turnstile remains the main defence. The limit only slows a single address down.

Behind a proxy, `request.ip` is the proxy's address until `trustProxy` is set. Every visitor would then share one limit. The deploy change must set `trustProxy` to the proxy's address. The README and the backlog say so. Locally and in tests `request.ip` is the real client.

The memory store is per process and resets on restart. That's fine on one VPS. Fastify's own `inject()` uses `127.0.0.1` unless `remoteAddress` is passed, which is how tests use two addresses.

Alternative: a hand-written fixed window. Rejected: memory growth, window edges and headers are already solved in the plugin, and abuse protection is the wrong place for new code.

### 3. Turnstile client

`verifyTurnstile(token, remoteIp)` posts JSON to the configured URL with `AbortSignal.timeout(5000)` and returns `'passed' | 'rejected' | 'unavailable'`. It sends `remoteip` (Cloudflare uses it as a signal; it isn't stored here). It doesn't check `hostname` or `action` (proposal, out of scope). The secret is never logged. Error codes are logged at info, since they're not personal data.

### 4. Notifications after the response

The handler stores the message, sends the 202, then starts `notify(message)` without awaiting it in the request. `notify` runs the email and the Telegram send in parallel (`Promise.allSettled`). Each one:

1. calls its service with `AbortSignal.timeout(5000)`;
2. on success, runs `UPDATE contact_messages SET emailed_at = statement_timestamp() WHERE id = $1 AND emailed_at IS NULL` (or the Telegram column);
3. on failure, logs at warn `{ notification: 'email' | 'telegram', status }` and nothing about the message.

A failure never throws out of `notify`. An unexpected error inside it is logged and swallowed, so it can't crash the process.

**Background task tracker.** `notify` promises are added to a set and removed when they settle. An `onClose` hook awaits every pending one before the database pool closes. Fastify runs `onClose` hooks in a fixed order, and the database hook is added in `server.ts` after `buildApp`. The tracker's hook must run first, so the shutdown test asserts the order: a notification in progress during SIGTERM still records its time. If the order is wrong, that test fails with a closed-pool error. Every send has a 5 s timeout, so the wait fits inside the 10 s shutdown deadline.

Why not await the notifications before responding: a slow Telegram would hold every visitor's request for up to 5 s, and a failure would tempt a non-2xx answer for a message that is in fact stored. Why not a queue now: the plan's outbox (C39) is the general fix, and until then the empty `*_at` columns are the record of what to retry.

### 5. Email and Telegram content

- **Email**: `from` = `CONTACT_EMAIL_FROM`, `to` = `CONTACT_EMAIL_TO`, `reply_to` = the visitor's email, `subject` = `Contact form: <name>` with every run of line breaks and control characters replaced by a space, cut to 150 characters. `text` holds the name, email and message as stored. No `html`, so Markdown and any HTML in the message arrive as plain text. Header `Idempotency-Key: contact-message/<id>`.
- **Telegram**: `chat_id` = `TELEGRAM_CHAT_ID`, `text` = name, email and message, no `parse_mode`, `link_preview_options: { is_disabled: true }` so a link in spam doesn't preview. If the text is over 4096 characters, the message part is cut and ends with `… (full text in the email)`. Lengths are counted the way Telegram counts them, in UTF-16 code units, which is JavaScript's `.length`.

### 6. Configuration

| Variable | Production | Development and test |
|---|---|---|
| `TURNSTILE_SECRET_KEY` | required | defaults to `1x0000000000000000000000000000000AA` (always passes) |
| `RESEND_API_KEY`, `CONTACT_EMAIL_FROM`, `CONTACT_EMAIL_TO` | required | optional: email is off unless all three are set |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | required | optional: Telegram is off unless both are set |

Setting only part of a group outside production is an error naming the missing ones, because it's almost certainly a mistake. `CONTACT_EMAIL_TO` must look like an email address. `CONTACT_EMAIL_FROM` must hold one, alone or as `Name <address>`. Messages about these variables never quote a key or token. The service base URLs aren't configuration: `buildApp` takes them as options with the real URLs as defaults, so only tests change them.

### 7. Logging

Fastify doesn't log bodies, and validation lines carry field names only. The new rules:
- The notifier logs the service and the status only, never the service's response body, which can echo the address.
- The Turnstile client logs error codes only.
- A database error on insert goes through the existing redaction of `err.detail`, which is where Postgres would put row values.

A test sends recognisable values through each failure path and asserts no log line contains them.

### 8. Tests

- A **stand-in HTTP server** in `api/src/testing/fake-services.ts`, on `127.0.0.1` with a random port. It serves siteverify, `/emails` and `/bot<token>/sendMessage`. Each test sets what it answers: success, rejection, 500, or never answering. It records the requests it got. `buildApp` gets its base URLs. These are real HTTP calls through the real `fetch` code, with no `fetch` mock.
- **Rate limit** with `inject({ remoteAddress })` for two clients. The window test passes a short `timeWindow` through a `buildApp` option (the production default is 15 minutes), not fake timers.
- **Hanging services** prove the 5 s timeouts and that the visitor isn't kept waiting.
- **Notifications** are awaited in tests through the tracker (`app.close()` or a test helper that waits for pending tasks), not by sleeping.
- **Shutdown**: the existing `shutdown.test.ts` setup, with a notification in progress at SIGTERM.

## Risks / Trade-offs

- **A notification can be lost** if the process dies (crash, SIGKILL) between commit and send → the message is stored and its `*_at` stays empty. The next change's retry job sends it later.
- **Telegram has no idempotency key** → a future retry after a timeout that actually succeeded could send a second Telegram message. The retry job will accept that: a duplicate notification is better than a missed one.
- **Fail closed on Turnstile outages** → if Cloudflare is down, nobody can send a message. Failing open would let spam through exactly when nobody is watching. The visitor gets 503 and can try later.
- **All visitors share one rate limit until `trustProxy` is set** → recorded for the deploy change, so it can't go live unnoticed.
- **5 per 15 minutes still allows more than Resend's 100 a day from many addresses** → Turnstile is the real gate. Beyond that the email simply fails (and is logged), and the message is still stored.
- **New dependency** → maintained by the Fastify team, Dependabot watches it, and `npm audit` runs in CI.
