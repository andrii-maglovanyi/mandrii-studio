# Backlog

Ideas, bugs and improvements noticed outside the current change. One line each, newest at the bottom. Turn an item into an OpenSpec change when it's ready to be planned.

- Impeccable UI skill (github.com/pbakaus/impeccable), once web/ has first pages: `npx impeccable install --scope=project`, add its .gitignore block, decide on telemetry, run `/impeccable init`. Kiro has no design hook, so run `npx impeccable detect` manually, or add it as a step in the CI `checks` job. Use `shape` inside OpenSpec design, not instead of it.
- Playwright: e2e tests (contact form, QR redirects) and visual checks; needed for Impeccable's rendered-page rules.
- OpenAPI tooling: contract linter (Spectral or Redocly) and type generation (openapi-typescript).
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
- `GET /posts/` (trailing slash) returns 404 with `No post has the id ""`. Decide: 404 for the route, or redirect to `/posts`.
- `POST /posts` with `Content-Type: text/plain` gets 400 (Fastify's text parser runs, then the schema fails), while other unsupported types get 415. Decide whether `text/plain` should be 415 too, and write it down.
- Response-schema guard: fail at startup (or in one test) when a route answers 2xx without a response schema, except bodyless 204. Today only the posts routes are covered.
- Before public exposure: build the validation summary (field list, count) once per request and share it between the `onError` log line and the error response. Today a near-1 MiB body with ~100 000 unknown fields is mapped twice.
- With the deploy change: production database roles. An owner role runs migrations; the API connects as an app role that can only read and write rows (no DDL, not a superuser).
- With the deploy change: a readiness endpoint that checks the database, separate from `/health` (liveness), so the host stops routing to an instance that can't reach the database without restarting it.
- With the contact form's notification retry job: add an attempt count and last error to `contact_messages`, give up after N tries with a warning, and claim rows with `FOR UPDATE SKIP LOCKED` so two job runs can't send twice.
- Public post list and post by slug, before the 26 Jan OpenAPI contract: today every `/posts` route is an owner route that also shows drafts.
- Transliteration of non-Latin tag names, Ukrainian first (names with no ASCII letter or digit are rejected today), together with the bilingual posts item above. Letters like `Ł` and `ß` also lose a character in the slug today (`Łódź` gives `odz`).
- Tag cleanup: tags that no post uses stay in the table. A job, or a delete when the last link goes, once the studio shows tags.
- If "C++" and "C#" being one tag ever matters: store a slug apart from the name's letters (a new migration).
- If slug changes ever come from more than one client at once: retry a post transaction more than once on a deadlock (`40P01`). Today one retry covers two posts swapping slugs; a three-way rotation could still give a 500.
- Contact form: a retry job for unsent notifications (`emailed_at` or `telegram_sent_at` empty, found through `contact_messages_unsent_idx`). A retry can duplicate: Telegram has no idempotency key, and Resend's key only covers 24 hours. Pairs with the attempt-count item above.
- With the deploy change, before the contact form is exposed: set Fastify's `trustProxy` to the proxy's address (otherwise every visitor shares one rate limit) and set `NODE_ENV=production` explicitly (otherwise the API starts with the Turnstile test secret and no notifications).
- Contact form with real Turnstile keys: check the siteverify answer's `hostname` (and `action`, if the widget sets one) against our own.
- Contact form: accept international (non-ASCII) email addresses. Today the email rule is ASCII only.
- Privacy, with the privacy page: request logs carry every client's IP as `remoteAddress` (`logging.ts`), contact visitors included, and Turnstile sends it to Cloudflare. Decide the log retention, or drop or truncate the address in logs, and say both on the privacy page.
