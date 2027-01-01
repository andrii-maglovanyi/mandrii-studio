# ADR-005: The API owns the owner's sign-in and sessions

- Status: Accepted
- Date: 2027-01-01. Recorded after the fact: the decision was agreed in explore on 2026-12-31 and built in add-owner-login, merged on 2027-01-01 (#45). Its `design.md`, at `openspec/changes/archive/2027-01-01-add-owner-login/design.md`, has the mechanics (decisions 1–8 and 13). The behaviour is in the `owner-auth` and `studio-sign-in` specs, with the bearer contract in `api-contract` and the Host restriction in `api-lifecycle`.

## Context

ADR-004 said the API would be the authentication boundary and kept the studio off the internet until it was. Until add-owner-login every `/studio/*` route took any request, so the studio could only run on 127.0.0.1 and nothing could be deployed. The owner also wanted to use the studio from a phone on the home Wi-Fi.

The constraints that shape the choice:

- One user: the owner, named by `OWNER_EMAIL`. No visitor accounts are planned.
- The browser never calls the API. Every API call comes from the studio's server code (Server Components and Server Actions), so the API sees one client.
- Passkeys come next (add-passkeys) and should build on the same sessions without migrating them.
- The owner signs in about once a month, often from the Mail app on a phone.
- No secret in a URL that reaches a server, a log or a `Referer`.
- No new dependency for the core: Postgres, `node:crypto`, the already installed `@fastify/rate-limit`, and the contact form's existing Resend request code (`api/src/contact/outbound.ts`, plain `fetch`).

## Options considered

Where sign-in lives:

- **The API owns sign-in and sessions**, and the studio only carries a token to it.
- **The studio owns login**, and calls the API with a shared secret. The API can't tell one session from another, so it can't sign out one device, and the studio becomes the security boundary, which contradicts ADR-004.

What a session is:

- **An opaque random token**, looked up in Postgres on each request.
- **A signed JWT**, checked without a lookup. It can't be revoked before it expires without a deny list, and a deny list brings back the database lookup it was meant to save.

## Decision

The API owns the owner's sign-in and sessions. We chose it over a studio-owned login because the API then decides every request on its own, each session can be ended, and ADR-004's boundary holds. We chose opaque tokens over JWTs because revoking a session is a delete, and one indexed lookup per request costs nothing at one owner.

The first way to make a session is an email link, agreed in explore with passkeys following in add-passkeys. The link needs no password to remember or store, and it stays as the way back in if a passkey is lost.

What this includes:

1. **Routes under the `auth` tag.** `POST /auth/sign-in-links` asks for a link, `POST /auth/sessions` exchanges a link's token for a session, and `DELETE /auth/session` ends the current one. Any other address gets the same 202 as a successful request for the owner's address, and no email is sent. Requests for the owner's address can also get 429 once the quota is used, or 503 when sending fails.
2. **Tokens.** 32 random bytes in base64url, stored only as `sha256(token)`. A fast hash is enough for a 256-bit random value; a slow hash protects guessable secrets such as passwords.
3. **Lifetimes, on Postgres's clock.** A link works once, for 15 minutes, and a new link ends every earlier one. A session lasts 30 days, and ends after 7 days without use. Every check is one SQL statement using `now()`.
4. **Every `/studio/*` request is checked** by one `onRequest` hook inside the `/studio` plugin, before the body is parsed. Without a valid session the API answers 401 with `WWW-Authenticate: Bearer`, and the OpenAPI contract declares the bearer scheme on every studio operation.
5. **The studio carries the token.** It keeps it in a `__Host-session` cookie (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`) and forwards it as `Authorization: Bearer`. The studio's redirect to `/sign-in` is a convenience; it checks only that the cookie exists.
6. **The link's token is in the URL fragment** (`/sign-in/link#<token>`), which browsers never send, and it is used only when the owner presses "Sign in", so a mail scanner that opens links can't spend it.
7. **The API accepts only loopback `Host` names**, in every mode, so a web page can't reach the unauthenticated sign-in route by DNS rebinding. The deploy change adds the public names.

## Consequences

Easier:

- The studio can be used from the phone at home today, and deploying it no longer waits on an authentication design.
- A session can be ended one at a time, and all of them with one SQL statement (the studio README has it).
- add-passkeys adds a way to make a session, not a new kind of session: it can add a column saying how the session was made.
- Sign-in has no password to store, reset or leak, and no third-party identity provider.
- Tests exercise the real check against the test database; other API tests pass a test-only `authenticateRequest` seam, which `buildApp` refuses in production.

Harder:

- **The owner's email account is as strong as the studio's lock.** It needs its own two-factor sign-in (README). Passkeys are meant to become the everyday way in.
- **Someone who knows the owner's address can spend the 5 sign-in emails per 15 minutes.** The limit counts only the owner's address, because every request reaches the API from the studio server. Per-visitor limits need `trustProxy`, which comes with the deploy change (backlog).
- **The owner's address can be told apart** by timing, a 503 during an email outage, or a used-up quota. Accepted: it appears on every email the owner sends.
- **Every accepted request updates its session row** (`last_used_at`). At one owner that's nothing; at many it would be a reason to batch the write.
- **A sign-out while the API is unreachable** deletes the cookie but leaves the session valid in the database until 7 idle days pass or its 30 days end, whichever comes first. A sessions list with "sign out everywhere" is in the backlog.
- **Email links depend on the mail app.** iOS mail apps that open links in their own browser sign in that browser, not Safari; the link page and README say so.

## Revisit when

- The project gets more than one user, or visitor accounts: sessions will need to point at a user, and the API would need a user table.
- Passkeys have been the everyday way in for a while: consider whether email links stay as recovery only, with a tighter limit.
- The production host is chosen (the deploy change): set `trustProxy`, the per-visitor limits and the API's public host names, and check that the studio and API names give the cookie and the Host check what they expect.
- Someone other than the studio server needs to call `/studio/*` (a CLI, a mobile app): decide how that client gets and stores its own token.
