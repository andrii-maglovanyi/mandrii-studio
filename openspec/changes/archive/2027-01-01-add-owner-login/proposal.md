# Proposal

## Why

The API's `/studio/*` routes take any request, so the studio can only run on 127.0.0.1 and nothing can be deployed (ADR-004: "the API will be the authentication boundary"). The owner wants to use the studio from a phone at home, and the deploy change needs login first. Decisions were agreed with the owner in explore on 2026-12-31: email sign-in links now, passkeys in the next change (add-passkeys), sessions owned by the API, home Wi-Fi access over HTTPS.

## What Changes

- **Sign-in by email link.** The studio's sign-in page asks for an email address. When it is the owner's (`OWNER_EMAIL`), the API emails a link through Resend that works once, for 15 minutes, and ends any earlier unused link. Every address normally gets the same 202; a failed email (503), the owner's used-up quota (429) and timing can still show which address is the owner's, which is accepted because that address is on every email the owner sends. Opening the link shows a "Sign in" button; the link is used only when it is pressed, so a mail scanner that opens links can't spend it.
- **Sessions in the API.** Pressing "Sign in" makes a session: a random token the API stores only as a hash in Postgres. It lasts 30 days, or ends after 7 days without use. The studio keeps the token in an `HttpOnly`, `Secure` cookie and sends it to the API as `Authorization: Bearer`.
- **The API checks every `/studio/*` request.** Without a valid session it answers 401 problem+json with `WWW-Authenticate: Bearer`. The OpenAPI contract declares the bearer scheme on those routes. **BREAKING** for any client of `/studio/*` without a session (today only the studio).
- **Sign out** ends the current session in the API and deletes the cookie. It sits in the menu at the rail's foot (beside the page title on a phone), which becomes an Account menu holding the theme choice and Sign out.
- **Signed out mid-task.** A studio page without a session goes to the sign-in page. A save, publish or delete that finds the session ended keeps what the owner typed, says so, and offers sign-in in a new tab. Each API request is accepted or refused whole; when one UI action makes several (save then tags, save then publish), the ones accepted before the session ended stay done and the screen says exactly what is still unsaved.
- **Rate limit.** At most 5 sign-in emails to the owner per 15 minutes. Requests for other addresses send nothing and don't count. Using a link has no limit: its 256-bit token can't be guessed, and a limit would only let someone lock the owner out.
- **API host check.** In every mode the API answers only `127.0.0.1`, `localhost` and `[::1]` in `Host` (421 otherwise; the deploy change adds public names), so a web page can't reach the now-public sign-in route by DNS rebinding (moved here from the backlog).
- **Home Wi-Fi.** A new opt-in studio command builds the studio and serves the production build over HTTPS on the network at `https://MacBook-Pro.local:3002`, through a small Node `https` server around Next, with a certificate made by `mkcert` (a Homebrew tool, approved). The development server is never exposed: its own endpoints run before the studio's checks. The `Host` check also allows that one configured name. The default commands still listen on 127.0.0.1 only, and the API stays on 127.0.0.1.
- **Configuration.** New API variables `OWNER_EMAIL` and `STUDIO_URL` (the address sign-in links point to), required in production; sign-in email reuses `RESEND_API_KEY` and `CONTACT_EMAIL_FROM`. New studio variable `STUDIO_HOST`.
- **Docs.** ADR-004's consequences, `studio/PRODUCT.md`, the READMEs (Wi-Fi setup, trusting the mkcert certificate on an iPhone), `.env.example` and `docs/backlog.md`.

Out of scope:

- Passkeys (the next change, add-passkeys, which approves `@simplewebauthn/server`).
- Deploying anything, `studio.mandrii.com`, HTTPS for `next start`, production cookie and host settings beyond what this change needs.
- A list of sessions or devices, "sign out everywhere", visitor accounts.
- A command-line recovery link (the email link covers recovery).
- Keeping unsaved text in the browser across a reload (still in the backlog).
- Rate limits per visitor address: every request reaches the API from the studio server (design.md §6).
- Ending every session at once from the studio (the README gives a `psql` command until a sessions list exists).
- Post statistics and the other planned studio sections.

## Capabilities

### New Capabilities

- `owner-auth`: the API side of owner login. Sign-in links (request, email, single use, expiry), sessions (create, check, expire, end), the session check on every owner route, rate limits, and what is stored.
- `studio-sign-in`: the studio side. The sign-in and link pages, the session cookie, going to sign-in without a session, Sign out, and what pages and actions do when the session has ended.

### Modified Capabilities

- `api-contract`: "The contract declares no authentication yet" becomes the bearer scheme on owner routes; operation tags gain `auth`; studio operations no longer say "currently unauthenticated"; the exact route list gains the three auth routes; `expiresAt` is a documented timestamp.
- `api-lifecycle`: configuration gains `OWNER_EMAIL` and `STUDIO_URL`, checked and never quoted, required in production; the API answers only local host names, in every mode.
- `api-logging`: sign-in tokens, session tokens and the owner's address never reach the logs.
- `studio-editor`: "Save problems are shown in the studio's words", "A failed save before a publication says so" and "Publish and unpublish from the editor" give an ended session the signed-out toast instead of the generic failure toasts.
- `studio-site`: "The Wi-Fi address is the one address" is added; "Not-found and error pages" and "Row action feedback" make room for the sign-in redirect and the signed-out toast; "The studio listens only on this machine" gains the Wi-Fi command; "Only local host names are served" gains the configured host; "Theme menu" is replaced by the Account menu (theme choices and Sign out), and "Studio navigation", the theme cookie, the first response and "New post button" name the Account button instead of the Theme button.

## Impact

- API: new `api/src/auth/` (routes, session hook, Postgres store, email), migration `0006` (sessions and sign-in links), `app.ts`, `server-app.ts`, `config.ts`, `openapi/` (security scheme, `auth` tag), `api/openapi.yaml`, regenerated `@mandrii/api-client`. Existing studio route tests get an explicit test authenticator (design.md §3).
- Studio: `studio/src/proxy.ts`, `studio/src/api/posts.ts` (token from the cookie), `actions.ts`, new `studio/src/app/sign-in/`, the rail and theme menu, `studio/package.json`, `studio/scripts/serve-wifi.ts` and `next.config.ts`'s `distDir` (Wi-Fi command, built into `.next-wifi`); `e2e/fake-api.ts` checks the bearer token and serves the auth routes; Playwright gives each test a session cookie.
- Dependencies: none new in npm. `mkcert` is installed with Homebrew on the owner's Mac, not used by the repo or CI.
- Owner setup: a Resend key and verified sender in `.env` (sign-in doesn't work without them), `mkcert -install`, and the mkcert root certificate trusted on the phone.
