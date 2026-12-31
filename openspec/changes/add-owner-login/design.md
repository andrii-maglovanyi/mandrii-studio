# Design

## Context

See proposal.md for why. What shapes the approach:

- The browser never calls the API. Every API call is made by the studio's server code (Server Components and Server Actions) through `studioApi()` in `studio/src/api/posts.ts`, which builds a Hey API client from `API_URL`. So the API sees one client, the studio server, and `request.ip` is always 127.0.0.1.
- `buildApp()` registers the owner routes as one plugin under `/studio` (`api/src/app.ts`); `studio-routes.ts` already notes that "one hook there can protect all of them". It is called by `server-app.ts`, by `openapi/document.ts` (which builds the contract) and by about 20 test files, whose roughly 250 requests to `/studio/*` carry no credentials.
- `openapi/completeness.ts` allows only the tags `public`, `studio`, `contact` and `health`, rejects any `security` and any `securitySchemes`, and `npm test` compares the generated contract with the committed `api/openapi.yaml`. So a new route can't be committed until the contract rules and the file move with it.
- `@fastify/rate-limit` is already a dependency (the contact form uses it with `global: false`). Resend calls go through `contact/outbound.ts` (`readJson`, no redirects, never logs URLs, headers or bodies).
- Postgres is the clock for stored times (`now()`); comparing it with Node's clock is a known flake (`docs/backlog.md`).
- `api-logging` already censors `Authorization`, `Cookie` and `Set-Cookie` when headers are logged, and logged URLs leave out the query string.
- The studio's `proxy.ts` runs on every request and answers 421 unless `Host` is 127.0.0.1 or localhost. The studio's page tests run Playwright against `next start` on `http://127.0.0.1:32xx` with a fake API (`studio/e2e/fake-api.ts`). Some tests send their own `Cookie` header (`e2e/first-response.test.ts`) or call the fake API's `/studio/*` directly (`e2e/fake-api.test.ts`, `e2e/requests.ts`).
- The navigation guard (`studio/src/app/navigation-guard.tsx`) asks the editor's check with an address; on "Leave" the editor resumes with `router.push(href)` (`editor.tsx`). It has no way to resume something that isn't a navigation.
- Next 16.5.3: cookies can be set or deleted only in Server Actions and route handlers, not while a Server Component renders. `next start` can't serve HTTPS. `next dev` can, but it answers its own development endpoints (hot reload, `/__nextjs_launch-editor`, source frames and maps) before `proxy.ts` runs (`next/dist/server/lib/router-server.js`), and lets through requests without `Origin` (`block-cross-site-dev.js`), so on a network it would bypass the studio's host and session checks.
- `studio/src/app/posts/[id]/page.tsx` loads the post through one cached `loadPost()` from both `generateMetadata()` and the page. `actions.ts` calls `refresh()` after a save that changed the post, and the editor calls `router.replace('/posts/{id}')` after creating a post; both render the page again, which reads the post again.
- WebAuthn (next change) needs a secure context and a domain name, not an IP address, which is why Wi-Fi access uses HTTPS on `MacBook-Pro.local` (explore, 2026-12-31).

## Goals / Non-Goals

**Goals:**

- The API decides who is the owner; the studio only carries the token.
- No secret in a URL that reaches a server, a log or a `Referer`.
- Nothing the owner typed is lost because a session ended, and the screen says exactly what was saved.
- Tables and routes that add-passkeys can build on without a migration of what's here.

**Non-Goals:**

- Production settings: proxy trust, per-visitor rate limits, HTTPS for `next start`, the real host names.
- A user table. There is one owner, named by `OWNER_EMAIL`; sessions don't point at a user.

## Shape brief (Impeccable)

Operate mode, inside the established studio world (slate light, zinc dark, hairlines, one orange accent); mockups in `mockups/` (`node mockups/shoot.mjs <absolute mockups path>` from `studio/`).

1. **Job and outcome.** The owner signs in about once a month, on a laptop or a phone, often from the Mail app on the phone. Success: from the form to the post list in under a minute, with no doubt about what to do next or whether it worked.
2. **Direction.** One narrow column, no card or frame: the studio's "M" mark, the heading, one line of explanation, one field, one full-width orange button (`form-laptop-light.png`, `form-phone-light.png`, `form-phone-dark.png`). "Check your email" replaces the form in place (`sent-phone-light.png`). The link page has one button, "Sign in" (`link-phone-light.png`). No rail on these pages.
3. **States.** Empty form, sending (`sending-phone-light.png`), sent, rate limited or failed (`failed-phone-light.png`), signed out (`signed-out-phone-light.png`, a neutral note), session ended (`ended-phone-light.png`, an amber note: it is a warning, not a success), signing in (`signing-in-phone-light.png`), link expired or used (`link-expired-phone-dark.png`), the Account menu on a laptop and a phone (`account-rail-light.png`, `account-phone-dark.png`), and the signed-out toast in the editor with its Dismiss button (`toast-laptop-light.png`).
4. **Anti-goals.** An illustration, a split screen, a "Remember me" box, a password field, a second way to sign in on this page, any new colour.
5. **Constraints.** 44 px targets on a phone, WCAG 2.2 AA, `autocomplete="email"` and `inputmode="email"`, messages in a polite live region, focus moved to "Check your email" when it replaces the form and back to the field on "Use a different address", both themes from the first byte.

## Decisions

### 1. The API owns sign-in and sessions

New module `api/src/auth/`: routes, the session hook, a Postgres store (tested against the test database; no in-memory copy), and the sign-in email. Routes, all under the new contract tag `auth`:

| Route | Answer |
|---|---|
| `POST /auth/sign-in-links` `{email}` | 202; 400, 413, 415, 429, 503 |
| `POST /auth/sessions` `{token}` | 201 `{token, expiresAt}` with `Cache-Control: no-store`; 400, 413, 415 |
| `DELETE /auth/session` (bearer) | 204; 401 |

Both `POST` bodies are limited to 1 KiB; `email` has `maxLength: 254` and the contact form's pattern, `token` the pattern `^[A-Za-z0-9_-]{43}$`. The three routes' bodies stay inline in the contract, not named components: each is used once, so the exact list of 16 shared components stays as it is. There is no `GET /auth/session`: the studio learns that a session ended from the 401 of the request it was making anyway.

Alternatives were settled in explore: the studio owning login with a shared secret to the API (can't sign out one session, and contradicts ADR-004), and JWTs (can't be revoked without a deny list, which gives back the database lookup they were meant to save).

### 2. Tokens and tables

Tokens are `randomBytes(32)` in base64url (43 characters). The database stores `sha256(token)` as `bytea`. A slow hash (bcrypt, Argon2) protects low-entropy secrets such as passwords; a 256-bit random token can't be guessed, so a fast hash is enough and keeps the per-request check cheap (OWASP Session Management Cheat Sheet). Migration `0006-create-owner-auth.ts`:

- `sign_in_links`: `token_hash bytea primary key`, `created_at timestamptz default now()`, `expires_at timestamptz`, `used_at timestamptz null`.
- `owner_sessions`: `id uuid default uuidv7() primary key`, `token_hash bytea unique not null`, `created_at timestamptz not null default now()`, `last_used_at timestamptz not null default now()` (a null would fail the 7-day check, and a new session would never work), `expires_at timestamptz not null` (created plus 30 days), `check (expires_at > created_at)`. add-passkeys can add a column for how the session was made.

All times come from Postgres, and every limit is "valid while strictly before": a link while `now() < expires_at`, a session while `now() < expires_at` and `now() < last_used_at + interval '7 days'`. So the first rejected moment is exactly 15 minutes, 30 days and 7 days, which is what the tests pin (§13).

- **Making a link** is one transaction: take `pg_advisory_xact_lock` with one fixed key (a named constant, `signInLinkLock`), delete every earlier link, insert the new one. Deleting covers both "end unused links" and cleanup in one statement, since only the newest link may work. Without the lock, two requests under Postgres's default `READ COMMITTED` could both delete before either insert is visible, and both new links would work. An advisory lock rather than `LOCK TABLE` because it can be tested deterministically: a test holds the same lock in another transaction and checks with `testing/wait-until-blocked.ts` that `makeLink` waits.
- **Using a link** is one transaction: `UPDATE sign_in_links SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND now() < expires_at RETURNING 1`, then, if a row came back, delete ended sessions and insert the session. Two requests at once can't both match, so only one session is made.
- **Checking a session** is one statement: `UPDATE owner_sessions SET last_used_at = now() WHERE token_hash = $1 AND now() < expires_at AND now() < last_used_at + interval '7 days' RETURNING id`. That checks both limits and restarts the 7 days in one round trip. Every accepted request writes a row; at one owner that's nothing.

Cleanup needs no timer: the tables can't grow faster than sign-ins. Tests of the time limits set `created_at`, `last_used_at` and `expires_at` in SQL relative to `now()` and call the store inside the same outer transaction, so `now()` is the same instant for the setup and the check; otherwise a row made "exactly 15 minutes ago" is a few milliseconds older by the time it is checked, and a `<` to `<=` mutation can't fail. The store's methods therefore take an optional Kysely executor and use it instead of opening their own transaction.

### 3. Composition: one required `auth` option

`buildApp()` gets a required option:

```ts
auth: {
  store: AuthStore;                 // links and sessions (Postgres)
  signIn?: SignInSettings;          // ownerEmail, studioUrl, and the email sender; unset = not set up
  urls?: { resend?: string };       // tests only
  emailTimeoutMs?: number;          // 5 s by default
  // Tests only: replaces the whole decision, header parsing included.
  authenticateRequest?: (authorization: string | undefined) => Promise<'valid' | 'missing' | 'invalid'>;
}
```

The seam takes the raw `Authorization` header, not a token: the real decision rejects a missing or malformed header before there is a token to look up, so a token-level override could never let the existing headerless test requests through. Production leaves it unset and gets the real parser and the store's check. `buildApp` throws at startup when `authenticateRequest` is given while `NODE_ENV` is `production`, so the bypass can't reach production even through a wiring mistake.

The auth routes are always registered; without `signIn` the link route answers 503 "Sign-in by email is not set up." The session check is an `onRequest` hook added inside the `/studio` plugin, so encapsulation limits it to those routes and it runs before the body is parsed or validated (an unauthenticated invalid body gets 401, not 400). Without a usable header it answers 401 with `WWW-Authenticate: Bearer`; with a well-formed token it doesn't accept, `Bearer error="invalid_token"` (RFC 6750 §3). The scheme name is matched without case; anything that isn't `Bearer` plus one 43-character base64url token counts as no token. The problem's `detail` is "Sign in to use this route." A database error during the check is thrown on to the error handler like any other, so it becomes a 5xx, never a 401.

Call sites, all in task 2.5: `server-app.ts` (the Postgres store, `config.signIn`), `openapi/document.ts` (`unusedStore<AuthStore>()`, as it does for the other stores, and no `signIn`, so the document has every route; `unusedStore` moves to `api/src/testing/unused-store.ts` so `testAuth()` can use it too), and every test that calls `buildApp`. Those tests pass `testAuth()` from `api/src/testing/`, an `unusedStore` with `authenticateRequest` answering `valid`, so their 250 requests stay as they are; the session behaviour is tested in `api/src/auth/*.test.ts` with the real check. A test in `server-app.test.ts` proves the real composition answers 401, which catches the test helper wired into production.

Considered: sending a real token from every existing test. That changes 250 lines and proves nothing the dedicated tests don't. Also considered: a hook in `buildApp` keyed on the URL prefix; the contract test (every `studio` operation declares the scheme and documents 401) plus encapsulation covers that more simply.

### 4. Requesting and using a link

`POST /auth/sign-in-links` compares the address with `OWNER_EMAIL` in lower case. For another address it answers 202 at once and sends nothing. For the owner's it stores a link (ending earlier ones), sends the email and waits for Resend (5 s timeout, like the contact notifications); if the send fails it deletes the new link and answers 503, because a 202 would leave the owner waiting for an email that isn't coming. The earlier links stay ended; the owner asks again.

The same 202 for every address is the only thing that hides which address is the owner's, as OWASP's Forgot Password Cheat Sheet asks. Timing (the owner's request waits for Resend), a 503 during an outage and a 429 once the owner's quota is used all tell the owner's address apart. That is accepted and specified ("The owner's address isn't secret"): it is in the From and Reply-To of every email the owner sends.

The link is `STUDIO_URL + "/sign-in/link#" + token`. The fragment is never sent in an HTTP request, so the token doesn't reach the studio's or a proxy's logs or a `Referer` header; the link page's script reads it. `STUDIO_URL` comes from configuration, never from `Host`, so a forged `Host` can't send the owner a link to another site.

`POST /auth/sessions` answers one 400 problem, "This sign-in link is invalid, used or expired.", for all three cases. Not 401: a 401 must carry a `WWW-Authenticate` challenge for the request's own credentials, and this token is in the body. Not 410: it would tell a guesser that a token had existed. Its 201 has `Cache-Control: no-store`, because it carries a credential (RFC 9111 §5.2.2.5).

### 5. The sign-in email

Plain text through Resend, with the contact form's key and sender (`RESEND_API_KEY`, `CONTACT_EMAIL_FROM`); the request code is shared with the contact notifications (`outbound.ts`, the Resend URL), the message is new (`auth/email.ts`). `OWNER_EMAIL` is a separate variable from `CONTACT_EMAIL_TO`: the sign-in address is a credential, and the place contact messages go may change on its own.

```
Subject: Sign in to Mandrii Studio

Sign in to Mandrii Studio with this link:

https://macbook-pro.local:3002/sign-in/link#<token>

It works once, for 15 minutes. If you didn't ask to sign in, you can ignore this email.
```

### 6. Rate limit: the owner's emails only

OWASP's guidance is a per-account limit, not a global lockout. So only requests for the owner's address count: 5 per 15 minutes. `@fastify/rate-limit` (already installed), registered again inside the auth plugin, on the link route with `hook: 'preHandler'` (so the parsed body is there), a fixed `keyGenerator` (every request comes from the studio server, so per-address keys would count nothing useful) and an `allowList` that exempts any address other than the owner's; they send nothing, so they cost nothing. The `allowList` and the handler call the same exported `isOwnerAddress()`, so they can't disagree about case. Its error is a 429 problem with the code `SIGN_IN_RATE_LIMITED`, `Retry-After` and its own text in `problem.ts` ("Too many sign-in emails."), not the contact form's. The contact form registers its limiter inside its own plugin; `fastify-plugin` lifts it only into that plugin's scope, and the auth plugin is a sibling, so each has its own limiter and error code (checked with two sibling plugins on 2026-12-31: each route answered its own code). A test with the contact routes registered pins that the link route's 429 says `SIGN_IN_RATE_LIMITED`. A `rateLimit` option on `auth` shortens the window for a test, as the contact form's does. The plugin's `X-RateLimit-*` headers are turned off (`addHeaders` and `addHeadersOnExceeding` set them to `false`, keeping only `retry-after`): the owner's requests pass the limiter and others skip it, so the headers would otherwise tell two identical 202s apart.

Using a link has no limit. A 256-bit token can't be guessed in any number of tries, so a limit there gives no protection and would let anyone lock the owner out of a link already in the inbox. Someone who knows the owner's address can still spend the 5 emails in a window; today only the owner's network can reach the studio, and passkeys (next change) won't depend on email. Per-visitor limits need the studio to forward the client's address and the API to trust it, which belongs with `trustProxy` in the deploy change (backlog).

### 7. The studio carries the token

- **Cookie.** `__Host-session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Expires` at the session's `expiresAt`. The `__Host-` prefix makes the browser refuse the cookie unless it is `Secure`, has `Path=/` and no `Domain`, so a sibling subdomain can't set or overwrite it. `Lax` rather than `Strict`: with `Strict`, opening the studio from a link in Mail or Notes would arrive without the cookie and look signed out; `Lax` still keeps the cookie off cross-site `POST`s, and Next's Server Actions also compare `Origin` with `Host`. The 7-day idle limit is the API's; the cookie only carries the 30-day ceiling.
- **Forwarding.** `studioApi()` becomes `async`, reads the cookie with `cookies()` and sets `Authorization: Bearer` on its client. Its callers (`app/page.tsx`, `posts/[id]/page.tsx`, `actions.ts`) add `await`. Without a cookie it sends nothing and answers as the API would have: `signed-out`. A 401 becomes `{ ok: false, reason: 'signed-out' }` for actions and a `SignedOutError` for page loads. The editor page's cached `loadPost()` turns that into `redirect('/sign-in?ended=1')` itself, so `generateMetadata()`, which runs first, redirects as well instead of reaching the error page; the list page does the same in its loader. The cookie can't be deleted during a render; a stale one is harmless, because the next sign-in replaces it.
- **The sign-in page's notes** (`?ended`, `?signed-out`) depend only on which parameter is present; its value is never shown or followed.
- **Sign-in and sign-out actions** live in `studio/src/app/sign-in/actions.ts`: request a link (returning `sent`, `rate-limited` with seconds, or `failed`), use a link (set the cookie, then `redirect('/')`), sign out (call `DELETE /auth/session` with a 2-second timeout rather than the usual 8, expire the cookie whatever the API answered, `redirect('/sign-in?signed-out=1')`). Expiring uses `cookies().delete({ name: '__Host-session', path: '/', secure: true, httpOnly: true, sameSite: 'lax' })`: the string form `delete('__Host-session')` writes the expired cookie without `Secure` (`next/dist/compiled/@edge-runtime/cookies`), and browsers refuse any `__Host-` cookie without it, so the stale cookie would stay. Tests read the `Set-Cookie` header and the browser's cookie jar. When the API can't be reached, sign-out leaves that session valid in the database until its 7 idle days pass; the browser no longer holds it.

### 8. Proxy: host check, then a redirect for page loads only

`proxy.ts` keeps its host check, now an exact match on the `Host` with a trailing `:port` removed and lower-cased (today it only strips the port), and adds the name from `STUDIO_HOST` (lower-cased; it must be a plain host name, checked when the proxy module loads). With `STUDIO_HOST` set, a page navigation (`Sec-Fetch-Mode: navigate`) to `127.0.0.1` or `localhost` is redirected to `https://<STUDIO_HOST>:<port>` first, so the sign-in cookie and the page that sends a link share one origin. Only navigations: Next's own fetch of a Server Action's redirect target goes to `localhost:<port>` without that header and must not be redirected. After it, a `GET` or `HEAD` without `__Host-session` for anything other than `/sign-in`, `/sign-in/link` and Next's own files (`/_next/`, `/favicon.ico`) gets a 307 to `/sign-in`. Every other method passes: a Server Action is a `POST` to the page's address, and a redirect there would replace the action's answer, so the editor couldn't keep its text and show the signed-out toast. The action finds no cookie and answers `signed-out` itself (§7). The proxy checks only that the cookie exists: asking the API on every request would double the calls, and the API is the boundary.

### 9. Pages

- `studio/src/app/sign-in/page.tsx`: the form (a client component with `useActionState`), the "sent" state in place, and the `ended` and `signed-out` notes from the query. While the action runs (`isPending`), the button reads "Sending…" and is disabled, so a double press sends once. Until hydration the form's button is rendered `disabled`, with a `<noscript>` note, so a submit before React starts can't skip the pending guard. After hydration, pending states use `aria-disabled="true"` and a guard in the submit handler rather than native `disabled`, which would drop the focused button's focus to `<body>`; the pending words ("Sending…", "Signing in…") also go to the live region, because a changed label alone isn't reliably announced. The live region is rendered empty from the start and named in the field's `aria-describedby`, so VoiceOver reads a message even when focus moves to the field at the same moment. A 400 whose `errors` name `email` (an address the browser accepts but the API's rule doesn't, such as `owner@localhost`) becomes the field's own problem, not the generic failure. The address in "Check your email" wraps with `overflow-wrap: anywhere`. Disabling the focused button would drop focus to `<body>`, so every outcome places it: "Check your email" gets focus on its heading (`tabIndex={-1}`); a failure returns focus to the field after the live region is updated; "Use a different address" is a `<button>` styled as a link (it acts in place) and brings the form back with the address and focus in the field.
- `studio/src/app/sign-in/link/page.tsx`: the server can't see the fragment, so its HTML renders "Sign in" disabled. A client component reads `location.hash` (or the token kept from a reload), checks its shape, copies it to `sessionStorage`, removes the fragment with `history.replaceState`, and only then enables the button; a press before the script runs does nothing. The page is headed "Finish signing in" and says "Sign in to this browser on this device.": Gmail and Outlook on iOS may open links in their own built-in browser, whose cookies the owner's Safari tab never sees. The README says to open the link in the browser the studio runs in (in Gmail, "Open in Safari"), at the same address as `STUDIO_URL`. The kept copy survives iOS reloading the tab on the way back from Mail; it is deleted after a success or a terminal 400, so a reload after either shows the right state. The token is used only when the button is pressed, because mail scanners (Microsoft Defender Safe Links and others) open links in emails to check them, and a link spent on open would arrive already used. While it runs the button reads "Signing in…" and is disabled. A terminal 400, or no kept token, shows "Link expired" with focus on that heading. Any other failure (5xx, timeout, no answer) keeps the token, says "Couldn't sign in. Try again." in a live region and gives focus back to the enabled button; the token is deleted only after a success or a 400. "Check your email" adds "Open the link on this device, in this browser. It opens a new tab."
- The rail hides itself on `/sign-in*` (it already reads the pathname); the sign-in pages render no Account button. The pages keep the root layout, so the theme cookie still applies from the first byte.

### 10. Account menu and a guard that can resume an action

`theme-menu.tsx` becomes `account-menu.tsx`: a Base UI menu with a person icon (lucide `CircleUser`) named "Account", a labelled radio group "Theme" (System, Light, Dark) and, after a separator, "Sign out" (`account-rail-light.png`, `account-phone-dark.png`). The theme logic and cookie are unchanged. One control in the same two places (rail foot, beside the phone heading) keeps the phone row at two buttons, as GitHub and Linear group appearance and sign-out under the account. The button no longer shows the current theme's icon; the choice is visible, checked, when the menu opens. Considered: a separate Sign out button (a third 44 px control in the phone heading row, for an action used about once a month), and "Sign out" inside a menu still named "Theme" (the name would hide it).

The navigation guard's check takes a leave request instead of an address: `{ kind: 'navigate', href } | { kind: 'action', run: () => void }`. `GuardedLink` sends `navigate`; Sign out sends `action` with the sign-out call. The editor keeps the request in `leaving`, and on "Leave" runs `router.push(href)` or `run()`; Cancel drops it. The leave dialog's wording ("Leave without saving?") fits both. With no check registered (every page but the editor), Sign out runs at once. A request made while a save runs is held, as a link is today, and handled when it ends, so text typed during the save still opens the dialog. During a new post's first creation a link is still refused, but a Sign out is held: the creation's own completion handles it before the route changes. On success with nothing typed meanwhile, the post is saved, so it signs out (the action redirects to `/sign-in`, so the editor skips its `router.replace`); on success with text typed during the create, or on failure, the unsaved work opens the leave dialog with "Sign out", the same rule as for a held save. The action request also carries the Account button (`from`), as a guarded link carries its source, so Cancel returns focus there. Base UI closes the menu when an item is chosen, so the pending state goes on the Account button: `aria-busy`, the name "Account, signing out…", and further choices ignored. A held request is also released after a publication, which Next queues behind like any Server Action. For an `action` request the dialog's confirm button reads "Sign out". The editor resumes through a pure `resumeLeaveRequest(request, router)` helper, which Vitest tests without a DOM (the repo has no DOM test environment, and adding one is a dependency). The phone editor has no Account menu (its header is full); the owner signs out from the list, so these cases are tested at laptop width.

### 11. Signed out during an action

One UI action can make several API requests (create then tags, change then tags, save then publish). Each is accepted or refused whole by the API; the session can end between them. The editor already treats each step's result on its own (a change that succeeded counts as saved even when the tags request fails, "Tags fail to save"), so `signed-out` is one more failure reason at any step: what the API accepted stays accepted and shows as saved, what it refused stays unsaved, and nothing after the refused step is sent.

Two existing reloads would undo that: `savePost()` and `createDraft()` call `refresh()` after a change, and a new post's first save calls `router.replace('/posts/{id}')`. Each renders the page again, its load gets 401, and the redirect to sign-in throws the editor away. So `signed-out` stops the action at once: `savePost()` sends no tags request after a refused change, and a publication isn't sent after a refused save (other failures keep today's behaviour). The actions skip `refresh()` when any step answered `signed-out`. Instead of `router.replace`, the editor calls one `adoptCreated(post)`: it sets the saved post, the saved title, body, slug and tags from what the API stored (its slug may differ from the preview, for a date or a `-2`), keeps as unsaved only what the API didn't take (the refused tags, text typed meanwhile), recomputes whether the slug follows the title, derives the heading from the saved post rather than the page's `post` prop, sets `document.title`, and changes the address with `window.history.replaceState(null, '', '/posts/{id}')`, building it only from an id that matches the UUID pattern (anything else falls back to `router.replace`), which Next's App Router supports and keeps in sync with `usePathname` (Next docs, "Linking and Navigating: Native History API") without rendering the route. That covers create-then-tags and create-then-publish.

The rendered tree still came from `/posts/new`, so the next successful save or publication's `refresh()` would render the `[id]` route and remount the editor. That first success after `adoptCreated` therefore goes through the editor's existing first-save handoff: fields read-only while it runs, pending toasts, caret and scroll kept in `sessionStorage`, then `router.replace('/posts/{id}')`. Later saves refresh as usual.

`signed-out` replaces the generic failure toasts ("Couldn't save the post…", "Not published: …", `Couldn't delete "Hello"…`) with "You're signed out. Sign in, then try again.", which stays until dismissed (the owner has another flow to finish first). Its link to `/sign-in` has `target="_blank"`, `rel="noopener"` and the name "Sign in (opens in a new tab)" (`toast-laptop-light.png`). Today's toast (`components/ui/toast.tsx`) renders a title and Dismiss only, so the toast data gains a `link: { href, label }` field that the toast renders with 44 px targets on a phone. The signed-out toast never goes through the first-save `sessionStorage` handoff, so `readToasts()` keeps accepting only a title and a type, and drops a stored toast with any other field. The signed-out toast has one fixed id; each refusal closes it and adds it again, as an urgent toast, so Base UI announces it and shows it as the newest; the next accepted action closes it. In the new tab the owner signs in; the cookie then exists for the first tab too, so pressing Save again there works with the text as it was. List row actions undo their optimistic change as for any failure. Keeping a draft in the browser across a reload stays in the backlog.

### 12. Home Wi-Fi

- `npm run wifi -w studio` builds into its own folder, so `npm test` rebuilding `.next` can't break a running phone session. `next.config.ts` reads `distDir` from `STUDIO_DIST_DIR` (`.next` by default); the npm script sets `STUDIO_DIST_DIR=.next-wifi` and `NODE_ENV=production` for both `next build` and the server, which loads the same config. `studio/tsconfig.json` lists `.next-wifi/types/**/*.ts` beside `.next`'s, so Next doesn't rewrite the tracked file; if both folders' route types clash, a committed `tsconfig.wifi.json` is selected through `typescript.tsconfigPath` for the Wi-Fi build instead. `.next-wifi/` is in `.gitignore` and the ESLint ignores.
- The server is `studio/scripts/serve-wifi.ts`, run with Node 26's type stripping as `e2e/fake-api.ts` is, included in `studio/tsconfig.json`, and started only under `import.meta.main`, so its checks can be imported by tests. Before it listens it checks, each failure exiting 1 with a message naming what to fix:
  - `certs/studio.pem` and `certs/studio-key.pem` exist (else the `mkcert` commands), the certificate is valid now and its names include `localhost` and `STUDIO_HOST`;
  - `NODE_EXTRA_CA_CERTS` names a readable file: the npm script sets it to `$(mkcert -CAROOT)/rootCA.pem`, because Node reads it only at process start;
  - `STUDIO_HOST` passes the proxy's own rule, and `PORT` is an integer from 1 to 65535;
  - `.next-wifi/BUILD_ID` exists;
  - nothing answers on `127.0.0.1:<port>` (on macOS `0.0.0.0:3002` can bind while `npm run dev` holds `127.0.0.1:3002`, so the phone would reach this server and the Mac the old one); else it names the port and `npm run dev`.

  It then starts Next's documented custom server, `next({ dev: false, dir, hostname: 'localhost', port })`, inside `https.createServer({ key, cert }, handler)` from `node:https`, listening on `::` with `ipv6Only: false`, which on macOS takes IPv4 and IPv6 alike (an iPhone often tries IPv6 first for a `.local` name), and `${PORT:-3002}`. The loopback probe checks `127.0.0.1` and `[::1]`, and refuses if either answers: a `::` socket still binds when one of them is taken, and connections then go to whichever socket was there first. The hostname and port matter: after a Server Action redirects (sign-in, sign-out), Next fetches the target page from its own origin, which defaults to `localhost:3000` (the API's port); with the right port, and the mkcert root trusted, that fetch succeeds instead of logging `failed to get redirect response` and costing the browser a second round trip. Only HTTPS listens on that port, and every request goes through Next's normal handling, `proxy.ts` included. No dependency; production deploys still use `next start` or standalone output behind a real proxy.
- Why not `next dev -H 0.0.0.0 --experimental-https`: the development server answers its own endpoints before `proxy.ts` runs, so the network could reach `/__nextjs_launch-editor` (which opens a given file in the owner's editor) and the source frame and source map endpoints with no session and any `Host` (Context). The production build has none of them. The cost is a build before each Wi-Fi session and no hot reload on the phone, which fits checking the studio from the sofa rather than developing on it.
- Certificates: `mkcert -install`, then `mkcert -cert-file certs/studio.pem -key-file certs/studio-key.pem MacBook-Pro.local localhost 127.0.0.1`. `certs/` is in `.gitignore`. The phone trusts the mkcert root once: AirDrop `rootCA.pem` from `mkcert -CAROOT`, install the profile, then turn on full trust under Settings > General > About > Certificate Trust Settings. The README gets these steps.
- The API keeps listening on 127.0.0.1; `.env` sets `STUDIO_URL=https://MacBook-Pro.local:3002`, which also opens on the Mac itself.
- What the network can reach: a request with another `Host` gets 421; without a session every page redirects to sign-in; the built `/_next/static` files (the studio's compiled client code, no data) load for the sign-in page; the API isn't reachable. The README still says to run it on the home network only, and notes that cookies aren't separated by port, so another local server on `MacBook-Pro.local` would receive `__Host-session` too; none runs there.
- Its live test is a Playwright test, so it runs after `next build`. It makes a throwaway certificate with `openssl` (already on macOS and CI, no dependency) for `localhost` and `127.0.0.1`, builds into a test folder, and spawns `node scripts/serve-wifi.ts` directly (not through `npm run`, whose child could outlive the test) with `NODE_ENV=production`, `STUDIO_DIST_DIR` and `NODE_EXTRA_CA_CERTS` in its environment, on its own ports (3208 and 3209); `afterAll` sends `SIGTERM`, waits for the exit and checks the port is free. It checks HTTPS, plain HTTP, the 421, a 404 for `/__nextjs_launch-editor` with a session cookie, the loopback-port refusal, and a real sign-in and sign-out through Server Action redirects with no `failed to get redirect response` in its output.

### 13. API host check, in every mode

The backlog's DNS-rebinding item moves here, because `POST /auth/sign-in-links` is now an unauthenticated route that sends email. Listening on 127.0.0.1 doesn't stop it: a page can point its own name at 127.0.0.1 and the browser still treats the answer as that page's. An `onRequest` hook in `buildApp`, before the routes, answers 421 problem+json "This address is not served here." unless the raw `Host` header (`request.headers.host`, never `request.host`, which a later `trustProxy` would take from `X-Forwarded-Host`), with a trailing `:port` removed and lower-cased, equals `127.0.0.1`, `localhost` or `[::1]` exactly. It is on in every mode, production included: Wi-Fi doesn't need it off, because the phone talks to the studio and the studio calls the API at `127.0.0.1`. The deploy change adds the public names. A new optional `hostCheck` option turns it on and is off by default; only `server-app.ts` passes it, always, so tests that send raw sockets with `Host: test` keep their behaviour. The hook is exported on its own and also tested on a bare `Fastify({ trustProxy: true })`, the only setup where `request.host` and the raw header differ. The backlog item's other half, rate-limiting `/studio`, is dropped on purpose: without a session every `/studio` request now ends with a cheap 401 before any query. Production's allowed names come with the deploy change.

### 14. Tests

- **API.** `api/src/auth/*.test.ts` with the Postgres store and the fake Resend (`testing/fake-services.ts`): every scenario of `owner-auth`, with each time limit tested at the last accepted second and the exact first rejected moment, and a mutation per comparison (`<` to `<=`); cleanup tested both ways (ended rows gone, live ones kept), with a mutation that drops the cleanup's `WHERE`. The logging scenarios search captured logs for the tokens and the address. Contract tests check the security scheme on every `studio` operation and its absence elsewhere.
- **Studio unit.** The proxy (host names in any case, methods, the redirect, Next's files passing), the 401 and no-cookie mapping in `posts.ts`, the `Retry-After` rounding, the guard's two kinds of request, the Wi-Fi server's options and refusals (no certificate, a bad `STUDIO_HOST`).
- **Studio pages.** The fake API checks the bearer token after it strips its `/actions` and `/empty` prefixes, so the action servers prove forwarding too, and `__reset` also clears `__end-session`, so one failed test can't leave a worker signed out. It answers 401 on `/studio/*` unless `Authorization` is `Bearer` plus its one valid token, so every existing page test also proves the token is forwarded; tests that open `/` assert the post list, not a sign-in layout that looks alike. Playwright's `use.storageState` gives every test that cookie; the sign-in tests start from an empty context. Tests with their own `Cookie` header (`first-response.test.ts`, `smoke.test.ts`) add the session cookie, and direct requests to the fake API's `/studio/*` (`fake-api.test.ts`, `requests.ts`, `headers.test.ts`, `errors.test.ts`, `binding.test.ts`) add the bearer token (task 3.1 lists them after a `grep`). The fake API gets `/auth/*` routes with controls for 429, 503, a used link, a held answer and an ended session (`__end-session`).
- **The `Secure` cookie on `http://127.0.0.1`.** Chromium treats loopback as a secure context, so it should store and send a `Secure`, `__Host-` cookie there. Task 1.1 checks this first in Chromium (the page tests) and WebKit (Safari on the laptop with the default command); if it doesn't hold, the page-test servers get a self-signed certificate behind a small TLS proxy and the browser uses `ignoreHTTPSErrors`. That is settled before any studio task.

## Risks / Trade-offs

- [The email account is as strong as the studio's lock] → It needs its own 2FA (README); passkeys come next and become the everyday way in.
- [Someone who knows the owner's address spends the 5 emails] → Email sign-in waits up to 15 minutes; only the home network reaches the studio for now; per-visitor limits with the deploy change (backlog).
- [The owner's address can be told apart by timing, outages and the quota] → Accepted and specified: it isn't secret (§4).
- [Sign-out while the API is down leaves the session valid in the database] → The browser no longer has the token; the session ends after 7 idle days. A "sign out everywhere" waits for the sessions list (backlog).
- [Next changes its custom-server API] → Used only by the opt-in Wi-Fi command and covered by its test; the default commands and the deploy don't depend on it.
- [The mkcert root CA on the Mac and phone could sign any site's certificate if its key leaked] → mkcert keeps the key in the user's own folder; the README says never to share `rootCA-key.pem`, and `mkcert -uninstall` removes trust.
- [An `HttpOnly` cookie can still be used by script on a compromised studio page] → The studio loads no third-party scripts; a Content-Security-Policy stays in the backlog.
- [The email app opens the link in its own built-in browser] → The link page says "Sign in to this browser on this device."; the README says to open it in Safari; the signed-out toast offers sign-in again.
- [A session must be ended everywhere before the sessions list exists] → The README's emergency steps, from the repo root: `set -a; . ./.env; set +a; psql "$DATABASE_URL" -c 'DELETE FROM owner_sessions; DELETE FROM sign_in_links;'`, which also ends an unused link.
- [WebKit refuses the `Secure` cookie on `http://127.0.0.1`] → If task 1.1 finds this, the sign-in page served over plain HTTP says to use the Wi-Fi address instead, so Safari doesn't look signed in and then show the form again.
- [A sign-in link opens `STUDIO_URL`, which the default dev command doesn't serve when it names `MacBook-Pro.local`] → The README pairs them: `npm run wifi` with `STUDIO_URL=https://MacBook-Pro.local:3002`, or the default command with `STUDIO_URL=http://127.0.0.1:3002` for the laptop alone.

## Migration Plan

1. Merge with migration `0006`; `npm run migrate` adds the two tables. Forward-only; nothing else changes in the database.
2. Before signing in, the owner sets `OWNER_EMAIL`, `STUDIO_URL` and the three email variables in `.env`, with a verified Resend sender.
3. From then on the studio shows the sign-in page until the owner signs in once.
4. Rollback: revert the merge. The two tables stay and are unused; dropping them would be a new migration.

## Open Questions

- The exact copy of the sign-in notes may change after the usability review; the specs fix only the phrases they quote.
