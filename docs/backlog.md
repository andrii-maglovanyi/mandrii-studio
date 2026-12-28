# Backlog

Ideas, bugs and improvements noticed outside the current change. One line each, newest at the bottom. Turn an item into an OpenSpec change when it's ready to be planned.

- Impeccable detector in CI: once web/ has real styling, add `npx impeccable@<version> detect` on the built pages as a step in the `checks` job (Kiro has no design hook, so today it runs only by hand).
- Playwright: e2e tests (contact form, QR redirects) and visual checks; needed for Impeccable's rendered-page rules.
- OpenAPI contract linter (Spectral or Redocly) once a second contract (links/) or an outside client exists.
- Pre-commit hooks (lefthook or husky): lint, typecheck and secret scanning (gitleaks) before each commit. Platform API keys (Telegram, Meta, YouTube, TikTok) make a leaked key the likeliest costly mistake.
- Maybe: docs MCP (e.g. Context7) for current library docs, only if agents keep getting APIs wrong; adds tool definitions to every session.
- Maybe: split TDD into a test-writer agent (test files only) and an implementer agent (no test files), plus a `git diff --name-only` check per role. Kiro custom agents can deny `fs_write` per path (shell needs limiting or the sandbox). Not worth it yet: ~2x tokens per task, and the AGENTS.md TDD rule plus review covers it. Revisit if agents weaken tests anyway or tasks run unattended.
- Bilingual posts (/en and /uk): write in one language (picked or detected), a model drafts the other on save, owner reviews and edits before publishing each language. One shared English slug; translations hang off the post. Track which source version a translation came from so edits mark it stale instead of overwriting manual fixes. Add hreflang links. Likely the Studio AI service's job, via a queue.
- When publishing exists: freeze the slug of a published post, or keep redirects from old slugs.
- Once posts are in a database: consider a trash/undo instead of permanent delete.
- If edits ever clash (two tabs): version check on PATCH with ETag / If-Match.
- Move to TypeScript 7 when typescript-eslint supports it (needs the TS 7.1 compiler API). Also check `eslint-plugin-sonarjs`: its `typescript` range is `>=5 <6.1.0`, so it blocks TypeScript 6.1 and later until a release widens it.
- CD, once a host is picked and the API has authentication: build a Docker image of `api/` in CI, publish it (e.g. GHCR), deploy to the host, and add a `production` environment with its secrets.
- Test coverage report in CI (`@vitest/coverage-v8`, report only at first; a threshold later if it helps).
- OpenSpec validation in CI (`openspec validate --all --strict`) once the CLI's `skills` dependency moves to a fixed `tar` (8.0.2+). Until then it pulls in high-severity advisories that fail dependency review.
- When CI has several jobs that path filters can skip (Go, Python): add a `ci-ok` job that `needs:` all of them, and require only that check in the ruleset.
- Maybe: actionlint for workflow files. Needs a non-GitHub action or a downloaded binary; the first CI run already catches syntax errors.
- Maybe: Dependabot `cooldown` (wait a few days after a release before proposing it), which avoids most freshly published malicious versions.
- Production build: compile `api/` to `dist/` and start it with `node`, so a production-only install (`npm ci --omit=dev`) can run it. Today `npm start` needs `tsx`, a devDependency. Part of the CD item.
- Titles made only of invisible characters pass validation: `\S` treats a zero-width space (U+200B) as visible. Reject titles with no visible character.
- A trailing slash reaches the routes that take an id or slug with an empty one: `GET /studio/posts/` returns 404 with `No post has the id ""`, and `GET /posts/` 404 with `No published post has the slug ""`. Decide: 404 for the route, or redirect to the list without the slash.
- `POST /studio/posts` with `Content-Type: text/plain` gets 400 (Fastify's text parser runs, then the schema fails), while other unsupported types get 415. Decide whether `text/plain` should be 415 too, and write it down.
- Before public exposure: build the validation summary (field list, count) once per request and share it between the `onError` log line and the error response. Today a near-1 MiB body with ~100 000 unknown fields is mapped twice.
- With the deploy change: production database roles. An owner role runs migrations; the API connects as an app role that can only read and write rows (no DDL, not a superuser).
- With the deploy change: a readiness endpoint that checks the database, separate from `/health` (liveness), so the host stops routing to an instance that can't reach the database without restarting it.
- With the contact form's notification retry job: add an attempt count and last error to `contact_messages`, give up after N tries with a warning, and claim rows with `FOR UPDATE SKIP LOCKED` so two job runs can't send twice.
- Transliteration of non-Latin tag names, Ukrainian first (names with no ASCII letter or digit are rejected today), together with the bilingual posts item above. Letters like `Ł` and `ß` also lose a character in the slug today (`Łódź` gives `odz`).
- Tag cleanup: tags that no post uses stay in the table. A job, or a delete when the last link goes, once the studio shows tags.
- If "C++" and "C#" being one tag ever matters: store a slug apart from the name's letters (a new migration).
- If slug changes ever come from more than one client at once: retry a post transaction more than once on a deadlock (`40P01`). Today one retry covers two posts swapping slugs; a three-way rotation could still give a 500.
- Contact form: a retry job for unsent notifications (`emailed_at` or `telegram_sent_at` empty, found through `contact_messages_unsent_idx`). A retry can duplicate: Telegram has no idempotency key, and Resend's key only covers 24 hours. Pairs with the attempt-count item above. Add the message id to the "notification not sent" warn line too, so one message can be found and resent by hand (the contact-notifications spec allows only the service and the outcome today).
- With the deploy change, before the contact form is exposed: set Fastify's `trustProxy` to the proxy's address (otherwise every visitor shares one rate limit) and set `NODE_ENV=production` explicitly (otherwise the API starts with the Turnstile test secret and no notifications).
- Contact form with real Turnstile keys: check the siteverify answer's `hostname` (and `action`, if the widget sets one) against our own.
- Contact form: accept international (non-ASCII) email addresses. Today the email rule is ASCII only.
- With the deploy change: set how long the host keeps logs (they carry every client's IP as `remoteAddress`), and replace "kept for a limited time" in `docs/privacy.md` with that period.
- With the web contact page: show `docs/privacy.md` (or a link to it) next to the form.
- A `PATCH /studio/posts/{id}` that changes nothing still moves `updatedAt` (the posts spec asks for it), while `PUT /studio/posts/{id}/tags` leaves it alone when nothing changes. Decide one rule for both, and change the spec with it.
- With the deploy change: fit the timeouts together. Fastify has no request or connection timeout set, and one `POST /contact` can take Turnstile 5 s, the database insert, then notifications 5 s, while shutdown gives up after 10 s. Set HTTP timeouts, make the shutdown deadline longer than the slowest accepted request, and set the host's termination grace period above that.
- With the deploy change: decide whether `/health` probes should write request log lines. Today each probe logs two info lines, a lot of volume at one probe every few seconds.
- Check `TELEGRAM_CHAT_ID` at startup (a number, or `@channel`), like the other contact variables. Today a typo shows only as a failed send.
- With the deploy change: in production, require `PORT` to be 1 to 65535. Today `0` is valid in every mode (tests use it for a random port), so a production host could listen on a port nobody knows.
- Contract coverage: a test that fails when a test run sees a status code `api/openapi.yaml` doesn't list explicitly for that route (today `default` covers anything unlisted). Needs a test-only response hook in `buildApp`, or collecting statuses across test files.
- Meetups planning: a big feature, the owner's idea still to be discussed. Plan it after the blog (public site and studio) and the contact page are done.
- Cross-posting from the studio: choose per post which platforms it goes to (Telegram, Facebook, Threads, Substack, ...), sent by the `publisher/` service. After the blog works end to end.
- Instant refresh on publish: the API (or the studio) calls a web route that runs `revalidateTag('posts')` and `revalidateTag('post:{slug}')`; the cached results (`unstable_cache` in `web/src/api/posts.ts`) are already tagged. Until then a change shows after the 60-second cache window. Natural with the studio change.
- Tag pages on the site (`/tags/{slug}`, from `GET /tags/{slug}/posts`); tags are plain text today.
- An excerpt in the post list: a new API field (`excerpt` or a summary of the body).
- `og:url` and canonical URLs, once the site's public address is configured (`metadataBase`).
- Next.js Cache Components (`cacheComponents`), if per-request rendering ever costs too much.
- A Content-Security-Policy for the site. Next needs per-request nonces for its inline scripts (middleware), which makes every page dynamic.
- Find out why the 404 and error pages have an empty server-rendered body (their text is only in the React payload, so it shows after JavaScript runs), and whether a non-streamed 404 is possible. Status codes are already right.
- Next itself answers 500 for a malformed percent-escape in the path (`/posts/%E0%A4%A`), before any page code runs. A 400 or 404 would be more accurate.
- Images in post bodies: decide on remote images (`next/image`, allowed hosts, sizes). Today an image shows as its alt text and nothing is fetched.
- Remove the root `overrides` for `@hey-api/shared` and `@hey-api/json-schema-ref-parser` once an `@hey-api/openapi-ts` release ships fixed `cross-spawn`, `semver` and `js-yaml`.
- With the deploy change, the web result cache (`unstable_cache` in `web/src/api/posts.ts`): a maximum age for stale results, a back-off while the API fails (today each request past the window retries, up to 8 s, and logs a stack), and a bound on "not found" entries: one per well-formed slug the API doesn't know and one per cursor it rejects (a size-limited cache handler, or clearing `.next/cache` on deploy).
- Studio list: title search (`q`), once filters by status and tag aren't enough. Decide the matching rules first: case, Ukrainian letters, whole words or substrings.
- Studio list: post counts per status ("Drafts (3)") for the studio's tabs, as a separate small endpoint or a field on the first page.
- Studio list indexes: once there are about a thousand posts, run `EXPLAIN ANALYZE` on `GET /studio/posts` and, if it sorts the whole table, add indexes on `(updated_at, id)` and `(created_at, id)` with a migration (design.md §6 of add-studio-list-api).
- Studio: `GET /studio/tags` (every tag, drafts' included, with counts), for a tag dropdown in the studio list. Today tags are chosen by clicking one on a post, because `GET /tags` lists only tags with a published post.
- API in development: answer only requests whose `Host` is `127.0.0.1` or `localhost`, as the studio does (`studio/src/proxy.ts`). The API listens on 127.0.0.1, but a web page in the owner's browser can reach its unauthenticated write routes through DNS rebinding.
- With the studio editor: after an edit, Back shows the earlier list from Next's client router cache without asking the API again (also from the browser's back-forward cache with JavaScript off). Decide how the list refreshes (`router.refresh()` after a save, or revalidating the path in the Server Action).
- Studio roadmap after add-tailwind, agreed with the owner on 2026-12-28, in this order:
  1. Optional post titles (posts spec, API, public site), for diary-style entries. An untitled post shows a title made from the start of its first sentence (cut at a word boundary), or its date when the body is empty: in the studio list (muted, so it reads as generated), and on the site as the heading, page title and link preview. The slug stays required; for an untitled post the studio suggests one from the date.
  2. API for the studio list: search (`q`) over title and body, case-insensitive only. Ukrainian letters stay distinct (і/ї, г/ґ, е/є are different letters); the apostrophes `'`, `’` and `ʼ` match each other. Plus post counts per status for the tabs.
  3. Studio post list, production-ready: sidebar, status tabs with counts, search, a table on laptop and stacked rows on phone, sortable column headers, the title opens the post, relative dates with the exact date on hover, a "no results" state naming the search. A "…" menu per row: View on site (published only), Publish/Unpublish, Delete with a confirmation naming the post; each a plain form that works without JavaScript (the API routes exist). Edit comes with the editor. Components: shadcn/ui on Base UI (shadcn's default base; React Aria was the alternative), icons from Lucide; both are new dependencies to approve in that change. Leave out stat cards (no analytics yet), checkboxes and bulk actions, folders, avatars.
  4. Theme toggle: System (default), Light, Dark, stored in a cookie so the server renders the right theme with no flash and the switch works as a plain form.
  Ideas to weigh while planning these (from Baserow's blog template, Ghost and WordPress): a featured-image thumbnail, an excerpt and meta description, an "idea" status before draft, a "needs update" view, where each post was cross-posted.
