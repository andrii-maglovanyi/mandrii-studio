# Design

## Context

See proposal.md for why. What shapes the approach:

- The browser never calls the API. Every API call is made by the studio's server code (Server Components and Server Actions) through `studioApi()` in `studio/src/api/posts.ts`, which builds a Hey API client from `API_URL`. So the API sees one client, the studio server, and `request.ip` is always 127.0.0.1.
- `buildApp()` registers the owner routes as one plugin under `/studio` (`api/src/app.ts`); `studio-routes.ts` already notes that "one hook there can protect all of them". About 250 test requests in `api/src/posts/*.test.ts` and `openapi/contract.test.ts` call `/studio/*` with no credentials.
- `@fastify/rate-limit` is already a dependency (the contact form uses it with `global: false`). Resend calls go through `contact/outbound.ts` (`readJson`, no redirects, never logs URLs, headers or bodies).
- Postgres is the clock for stored times (`now()`); comparing it with Node's clock is a known flake (`docs/backlog.md`).
- `api-logging` already censors `Authorization`, `Cookie` and `Set-Cookie` when headers are logged, and logged URLs leave out the query string.
- The studio's `proxy.ts` runs on every request and answers 421 unless `Host` is 127.0.0.1 or localhost. The studio's page tests run Playwright against `next start` on `http://127.0.0.1:32xx` with a fake API (`studio/e2e/fake-api.ts`).
- Next 16.5.3: cookies can be set or deleted only in Server Actions and route handlers, not while a Server Component renders. `next start` can't serve HTTPS; `next dev` can (`--experimental-https`, `--experimental-https-key`, `--experimental-https-cert`).
- WebAuthn (next change) needs a secure context and a domain name, not an IP address, which is why Wi-Fi access uses HTTPS on `MacBook-Pro.local` (explore, 2026-12-31).

## Goals / Non-Goals

**Goals:**

- The API decides who is the owner; the studio only carries the token.
- No secret in a URL that reaches a server, a log or a `Referer`.
- Nothing the owner typed is lost because a session ended.
- Tables and routes that add-passkeys can build on without a migration of what's here.

**Non-Goals:**

- Production settings: proxy trust, per-visitor rate limits, HTTPS for `next start`, the real host name.
- A user table. There is one owner, named by `OWNER_EMAIL`; sessions don't point at a user.

## Shape brief (Impeccable)

Operate mode, inside the established studio world (slate light, zinc dark, hairlines, one orange accent); mockups in `mockups/` (`node mockups/shoot.mjs <absolute mockups path>` from `studio/`).

1. **Job and outcome.** The owner signs in about once a month, on a laptop or a phone, often from the Mail app on the phone. Success: from the form to the post list in under a minute, with no doubt about what to do next or whether it worked.
2. **Direction.** One narrow column, no card or frame: the studio's "M" mark, the heading, one line of explanation, one field, one full-width orange button (`form-laptop-light.png`, `form-phone-light.png`, `form-phone-dark.png`). "Check your email" replaces the form in place (`sent-phone-light.png`). The link page has one button, "Sign in" (`link-phone-light.png`). No rail on these pages.
3. **States.** Empty form, sent, rate limited or failed (`failed-phone-light.png`), session ended (`ended-phone-light.png`), link expired or used (`link-expired-phone-dark.png`), the Account menu on a laptop and a phone (`account-rail-light.png`, `account-phone-dark.png`), and the signed-out toast in the editor (`toast-laptop-light.png`).
4. **Anti-goals.** An illustration, a split screen, a "Remember me" box, a password field, a second way to sign in on this page, any new colour.
5. **Constraints.** 44 px targets on a phone, WCAG 2.2 AA, `autocomplete="email"` and `inputmode="email"`, messages in a polite live region, both themes from the first byte.

## Decisions

### 1. The API owns sign-in and sessions

New module `api/src/auth/`: routes, the session hook, a store (Postgres, plus an in-memory one for unit tests as the other stores have), and the sign-in email. Routes, all under the new contract tag `auth`:

| Route | Answer |
|---|---|
| `POST /auth/sign-in-links` `{email}` | 202; 400, 413, 415, 429, 503 |
| `POST /auth/sessions` `{token}` | 201 `{token, expiresAt}`; 400, 413, 415, 429 |
| `DELETE /auth/session` (bearer) | 204; 401 |

There is no `GET /auth/session`: the studio learns that a session ended from the 401 of the request it was making anyway.

Alternatives were settled in explore: the studio owning login with a shared secret to the API (can't sign out one session, and contradicts ADR-004), and JWTs (can't be revoked without a deny list, which gives back the database lookup they were meant to save).

### 2. Tokens and tables

Tokens are `randomBytes(32)` in base64url (43 characters). The database stores `sha256(token)` as `bytea`. A slow hash (bcrypt, Argon2) protects low-entropy secrets such as passwords; a 256-bit random token can't be guessed, so a fast hash is enough and keeps the per-request check cheap (OWASP Session Management Cheat Sheet). Migration `0006-create-owner-auth.ts`:

- `sign_in_links`: `token_hash bytea primary key`, `created_at timestamptz default now()`, `expires_at timestamptz`, `used_at timestamptz null`.
- `owner_sessions`: `id uuid default uuidv7() primary key`, `token_hash bytea unique not null`, `created_at`, `last_used_at`, `expires_at` (created plus 30 days), `check (expires_at > created_at)`. add-passkeys can add a column for how the session was made.

All times come from Postgres. Using a link is one statement inside a transaction with the session insert:
`UPDATE sign_in_links SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING 1`. Two requests at once can't both match, so only one session is made. Checking a session is also one statement:
`UPDATE owner_sessions SET last_used_at = now() WHERE token_hash = $1 AND expires_at > now() AND last_used_at > now() - interval '7 days' RETURNING id`. That checks both limits and restarts the 7 days in one round trip. Every accepted request writes a row; at one owner that's nothing, and it needs no extra rule about when to write.

Cleanup runs when a link or session is made: `DELETE` links whose `expires_at` has passed and sessions past either limit. No timer, and the tables can't grow faster than sign-ins. Tests of the time limits set `created_at`, `last_used_at` and `expires_at` directly in SQL, relative to `now()`.

### 3. One hook guards `/studio`, and tests say how they authenticate

The session check is an `onRequest` hook added inside the `/studio` plugin, so encapsulation limits it to those routes and it runs before the body is parsed or validated (an unauthenticated invalid body gets 401, not 400). Without a usable header it answers 401 with `WWW-Authenticate: Bearer`; with a token it doesn't accept, `Bearer error="invalid_token"` (RFC 6750 §3). The scheme name is matched without case; anything that isn't `Bearer` plus one 43-character base64url token is treated as no token. The problem's `detail` is "Sign in to use this route."

`buildApp()` gets a required option, `authenticate: (token) => Promise<boolean>`. `createServerApp()` passes the Postgres check, so the running API can't start without it. The existing route tests pass `allowAnyRequest`, a named test helper in `api/src/testing/`, so their 250 requests stay as they are; the session behaviour is tested once, in `api/src/auth/*.test.ts`, with the real check. A test in `server-app.test.ts` proves the real composition answers 401, which catches wiring the test helper into production.

Considered: sending a real token from every existing test. That changes 250 lines and proves nothing the dedicated tests don't. Also considered: a hook in `buildApp` keyed on the URL prefix, which would also catch a future `/studio` route registered outside the plugin; the contract test (every `studio` operation declares the scheme and documents 401) plus encapsulation covers that more simply.

### 4. Requesting and using a link

`POST /auth/sign-in-links` compares the address with `OWNER_EMAIL` in lower case. For another address it answers 202 at once and sends nothing. For the owner's it stores a link, sends the email and waits for Resend (5 s timeout, like the contact notifications); if the send fails it deletes the link and answers 503, because a 202 would leave the owner waiting for an email that isn't coming.

The same 202 for every address stops casual guessing of the owner's address. It doesn't stop timing it (the owner's request waits for Resend). The address isn't treated as a secret: it is in the From and Reply-To of every email the owner sends. OWASP's forgot-password guidance asks for the uniform answer, which is what this does.

The link is `STUDIO_URL + "/sign-in/link#" + token`. The fragment is never sent in an HTTP request, so the token doesn't reach the studio's or a proxy's logs or a `Referer` header; the link page's script reads it. `STUDIO_URL` comes from configuration, never from `Host`, so a forged `Host` can't send the owner a link to another site.

`POST /auth/sessions` answers one 400 problem, "This sign-in link is invalid, used or expired.", for all three cases. Not 401: a 401 must carry a `WWW-Authenticate` challenge for the request's own credentials, and this token is in the body. Not 410: it would tell a guesser that a token had existed.

### 5. The sign-in email

Plain text through Resend, with the contact form's key and sender (`RESEND_API_KEY`, `CONTACT_EMAIL_FROM`); the request code is shared with the contact notifications (`outbound.ts`, the Resend URL), the message is new (`auth/email.ts`). `OWNER_EMAIL` is a separate variable from `CONTACT_EMAIL_TO`: the sign-in address is a credential, and the place contact messages go may change on its own.

```
Subject: Sign in to Mandrii Studio

Sign in to Mandrii Studio with this link:

https://macbook-pro.local:3002/sign-in/link#<token>

It works once, for 15 minutes. If you didn't ask to sign in, you can ignore this email.
```

### 6. Rate limits count all clients together

`@fastify/rate-limit` (already installed) on the two `POST` routes, with a fixed `keyGenerator`, so 5 link requests and 10 link uses per 15 minutes are counted for everyone together. Per-address limits would count nothing useful: every request comes from the studio server. The cost is that someone flooding the form can block email sign-in for up to 15 minutes; today the form is reachable only from the owner's own network, and passkeys (next change) won't depend on this limit. Per-visitor limits need the studio to forward the client's address and the API to trust it, which belongs with `trustProxy` in the deploy change (backlog).

### 7. The studio carries the token

- **Cookie.** `__Host-session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Expires` at the session's `expiresAt`. The `__Host-` prefix makes the browser refuse the cookie unless it is `Secure`, has `Path=/` and no `Domain`, so a sibling subdomain can't set or overwrite it. `Lax` rather than `Strict`: with `Strict`, opening the studio from a link in Mail or Notes would arrive without the cookie and look signed out; `Lax` still keeps the cookie off cross-site `POST`s, and Next's Server Actions also compare `Origin` with `Host`. The 7-day idle limit is the API's; the cookie only carries the 30-day ceiling.
- **Forwarding.** `studioApi()` becomes `async`, reads the cookie with `cookies()` and sets `Authorization: Bearer` on its client. Its callers (`app/page.tsx`, `posts/[id]/page.tsx`, `actions.ts`) add `await`. A 401 becomes `{ ok: false, reason: 'signed-out' }` for actions and a `SignedOutError` for page loads, which the page turns into `redirect('/sign-in?ended=1')`. The cookie can't be deleted during a render; a stale one is harmless, because the next sign-in replaces it.
- **Sign-in and sign-out actions** live in `studio/src/app/sign-in/actions.ts`: request a link (returning `sent`, `rate-limited` with seconds, or `failed`), use a link (set the cookie, then `redirect('/')`), sign out (call `DELETE /auth/session`, delete the cookie whatever the API answered, `redirect('/sign-in?signed-out=1')`).

### 8. Proxy: host check, then session check

`proxy.ts` keeps its host check and adds the name from `STUDIO_HOST` (lower-cased; it must be a plain host name, checked when the proxy module loads). After it, a request without `__Host-session` for anything other than `/sign-in`, `/sign-in/link` and Next's own files (`/_next/`, `/favicon.ico`) gets a 307 to `/sign-in`. It checks only that the cookie exists: the proxy can't ask the API on every request without doubling the calls, and the API is the boundary.

### 9. Pages

- `studio/src/app/sign-in/page.tsx`: the form (a client component with `useActionState`), the "sent" state in place, and the `ended` and `signed-out` notes from the query.
- `studio/src/app/sign-in/link/page.tsx`: a client component reads `location.hash`, removes it with `history.replaceState`, and shows "Sign in". The token is used only when the button is pressed, because mail scanners (Microsoft Defender Safe Links and others) open links in emails to check them, and a link spent on open would arrive already used. A missing token shows the expired state at once.
- The rail hides itself on `/sign-in*` (it already reads the pathname); the sign-in pages render no Account button. The pages keep the root layout, so the theme cookie still applies from the first byte.

### 10. Account menu

`theme-menu.tsx` becomes `account-menu.tsx`: a Base UI menu with a person icon (lucide `CircleUser`) named "Account", a labelled radio group "Theme" (System, Light, Dark) and, after a separator, "Sign out" (`account-rail-light.png`, `account-phone-dark.png`). The theme logic and cookie are unchanged. One control in the same two places (rail foot, beside the phone heading) keeps the phone row at two buttons, as GitHub and Linear group appearance and sign-out under the account.

The button no longer shows the current theme's icon; the choice is visible, checked, when the menu opens. Considered: a separate Sign out button (a third 44 px control in the phone heading row, for an action used about once a month), and "Sign out" inside a menu still named "Theme" (the name would hide it).

Sign out goes through the navigation guard (`navigation-guard.tsx`): with unsaved changes it opens the leave dialog first, and Cancel keeps the owner signed in.

### 11. Signed out during an action

The existing failure paths already undo optimistic list changes and keep the editor's state. They gain the `signed-out` reason, whose toast is "You're signed out. Sign in, then try again." with a "Sign in" link to `/sign-in` with `target="_blank"` and `rel="noopener"` (`toast-laptop-light.png`). In the new tab the owner signs in; the cookie then exists for the first tab too, so pressing Save again there works with the text as it was. Keeping a draft in the browser across a reload stays in the backlog.

### 12. Home Wi-Fi

- `npm run dev:wifi -w studio` runs a small script (`studio/scripts/dev-wifi.mjs`) that checks `certs/studio.pem` and `certs/studio-key.pem` at the repo root and, when either is missing, prints the `mkcert` commands and exits 1. Otherwise it runs `next dev -H 0.0.0.0 -p ${PORT:-3002} --experimental-https --experimental-https-key … --experimental-https-cert …`. Only HTTPS listens on that port.
- Certificates: `mkcert -install`, then `mkcert -cert-file certs/studio.pem -key-file certs/studio-key.pem MacBook-Pro.local localhost 127.0.0.1`. `certs/` is in `.gitignore`. The phone trusts the mkcert root once: AirDrop `rootCA.pem` from `mkcert -CAROOT`, install the profile, then turn on full trust under Settings > General > About > Certificate Trust Settings. The README gets these steps.
- `next.config.ts` adds `STUDIO_HOST` to `allowedDevOrigins`, so the dev server sends its scripts to the phone.
- The API keeps listening on 127.0.0.1; `.env` sets `STUDIO_URL=https://MacBook-Pro.local:3002`, which also opens on the Mac itself.
- Why `next dev` and not `next start`: `next start` has no HTTPS, and putting a TLS proxy (Caddy) in front of it is the deploy change's work. Why our own certificate: `--experimental-https` alone makes one for `localhost` only, which the phone can't use. `-H 0.0.0.0` listens on every network the Mac joins; without a session every page is the sign-in page and the API isn't reachable, but the README says to run it at home only.

### 13. Tests

- **API.** `api/src/auth/*.test.ts` with the Postgres store and the fake Resend (`testing/fake-services.ts`): every scenario of `owner-auth`, the logging scenarios (captured logs searched for the tokens and the address), and the config scenarios in `config.test.ts`. Contract tests check the security scheme on every `studio` operation and its absence elsewhere.
- **Studio unit.** The proxy (host names, the redirect, Next's files passing), the 401 mapping in `posts.ts`, the `Retry-After` rounding.
- **Studio pages.** The fake API answers 401 on `/studio/*` unless `Authorization` is `Bearer` plus its one valid token, so every existing page test also proves the token is forwarded. Playwright's `use.storageState` gives every test that cookie; the sign-in tests start from an empty context. The fake API gets `/auth/*` routes with controls for 429, 503, a used link and an ended session (`__end-session`).
- **The `Secure` cookie on `http://127.0.0.1`.** Chromium treats loopback as a secure context, so it should store and send a `Secure`, `__Host-` cookie there. Task 1.1 checks this first; if it doesn't hold, the page-test servers get a self-signed certificate behind a small TLS proxy and the browser uses `ignoreHTTPSErrors`. That is settled before any other studio task.

## Risks / Trade-offs

- [The email account is as strong as the studio's lock] → It needs its own 2FA (README); passkeys come next and become the everyday way in.
- [A flood of link requests blocks email sign-in for 15 minutes] → Only reachable from the home network for now; per-visitor limits with the deploy change (backlog).
- [The owner's address can be found by timing] → Accepted: it isn't secret (§4).
- [`--experimental-https` changes or goes away in a Next upgrade] → It is used only by the opt-in Wi-Fi command; the default commands don't depend on it.
- [The mkcert root CA on the Mac and phone could sign any site's certificate if its key leaked] → mkcert keeps the key in the user's own folder; the README says never to share `rootCA-key.pem`, and `mkcert -uninstall` removes trust.
- [An `HttpOnly` cookie can still be used by script on a compromised studio page] → The studio loads no third-party scripts; a Content-Security-Policy stays in the backlog.
- [A sign-in link opens `STUDIO_URL`, which the default dev command doesn't serve when it names `MacBook-Pro.local`] → The README pairs them: `npm run dev:wifi` with `STUDIO_URL=https://MacBook-Pro.local:3002`, or the default command with `STUDIO_URL=http://127.0.0.1:3002` for the laptop alone.

## Migration Plan

1. Merge with migration `0006`; `npm run migrate` adds the two tables. Forward-only; nothing else changes in the database.
2. Before signing in, the owner sets `OWNER_EMAIL`, `STUDIO_URL` and the three email variables in `.env`, with a verified Resend sender.
3. From then on the studio shows the sign-in page until the owner signs in once.
4. Rollback: revert the merge. The two tables stay and are unused; dropping them would be a new migration.

## Open Questions

- The exact copy of the sign-in notes may change after the usability review; the specs fix only the phrases they quote.
