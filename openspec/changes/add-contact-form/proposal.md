# Proposal

## Why

Visitors have no way to reach the owner. The `contact_messages` table exists, but nothing writes to it. The build plan (16 Jan) adds the contact form's API now, so the web form (28 Jan) only has to call it, and it adds spam protection before go-live (13 Mar), as the plan's open decisions recommend.

## What Changes

- `POST /contact` takes `name`, `email`, `message` and a Cloudflare Turnstile token. It answers 202 once the message is stored. The message is plain text and may contain Markdown, stored exactly as typed.
- Spam protection, in this order:
  - a hidden "honeypot" field that people leave empty. When it is filled, the API answers 202 and stores nothing;
  - a rate limit per client address on `POST /contact`, with 429 problem+json and `Retry-After`;
  - a Turnstile check on the server (Cloudflare's siteverify). A missing or failed token gets 400. If Cloudflare can't be reached, the request gets 503 and nothing is stored.
- After the message is committed, the API notifies the owner in two independent ways: an email through Resend and a Telegram message through the Bot API. `emailed_at` and `telegram_sent_at` record each one that succeeded. A failed or slow notification never changes the visitor's response.
- Email and Telegram text are sent as plain text, so formatting in a message can't inject anything. The email's reply-to is the visitor, and its Resend idempotency key is derived from the message id.
- New configuration: `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `CONTACT_EMAIL_FROM`, `CONTACT_EMAIL_TO`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. All are required in production. Outside production, Turnstile defaults to Cloudflare's always-pass test key, and a notification whose keys are unset is skipped. The secrets never appear in messages or logs.
- Shutdown waits for notifications already being sent, within the existing 10-second deadline.
- The visitor's name, email and message never appear in logs.

## Capabilities

### New Capabilities
- `contact-form`: the `POST /contact` endpoint, its field rules and its spam protection (honeypot, rate limit, Turnstile).
- `contact-notifications`: notifying the owner by email and Telegram after a message is stored, and recording which notifications were sent.

### Modified Capabilities
- `api-lifecycle`: the new configuration variables, and shutdown waiting for notifications in progress.
- `api-logging`: contact details never reach the logs.

## Out of scope

- The web form and the Turnstile widget (with the web pages, plan: 28 Jan).
- Retrying failed notifications, the cleanup job for expired messages, deleting messages by email address, and the privacy page text (next change, plan: 17 Jan).
- Extra fields (phone, subject, consent tickbox). Data minimisation: email is enough to reply.
- Storing the visitor's IP address. The rate limit keeps addresses in memory only.
- Rendering Markdown anywhere. That comes with the studio view of messages.
- Trusting a proxy's `X-Forwarded-For` (`trustProxy`). That comes with the deploy change, which fixes how the client address reaches the API.
- Checking Turnstile's `hostname` and `action` against our own values. Hostname management in the Cloudflare dashboard restricts the widget, and test keys can't exercise these checks.
- A shared rate-limit store (Redis). One server keeps the count in memory.

## Impact

- New: `api/src/contact/` (routes, schemas, store, Turnstile client, Resend and Telegram notifiers, the background task tracker), tests for each, and a local stand-in HTTP server in `api/src/testing/` for Turnstile, Resend and Telegram.
- Changed: `api/src/config.ts` (new variables), `api/src/app.ts` (the contact routes and their options), `api/src/server.ts`, `api/src/logging.ts` (redaction), `.env.example`, `api/README.md`.
- New dependency (approved): `@fastify/rate-limit` 11.3.1 (MIT, Fastify's official plugin). Its dependencies are `@lukeed/ms`, `ip-address`, `toad-cache` and `fastify-plugin`. Alternatives considered: a hand-written counter (code we'd own, with its edge cases) and no limit until go-live.
- No migration: the table already has every column.
- External accounts the owner sets up before go-live: a Turnstile widget (site key and secret), a Resend domain and a sending-only API key, and a Telegram bot with the owner's chat id. Development and tests need none of them.
