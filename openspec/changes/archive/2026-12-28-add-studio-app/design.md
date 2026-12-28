# Design

## Context

See proposal.md for why, and ADR-004 for why Next.js and why a second app. The current state that shapes the approach:

- `GET /studio/posts` (add-studio-list-api) takes `limit`, `cursor`, `status` (`draft`, `published`), `tag` (a slug: `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 1–100 characters), `sort` (`updatedAt`, `createdAt`, `publishedAt`) and `order` (`desc`, `asc`), all optional. A cursor is `^[A-Za-z0-9_-]+$`, at most 400 characters, and works only with the query it came from. Any bad, repeated or unknown parameter gets 400 problem+json. It returns `{ items, nextCursor }` of `StudioPostSummary` (`id`, `title`, `slug`, `status`, `publishedAt` or null, `tags`, `createdAt`, `updatedAt`). The studio routes are unauthenticated (`api/openapi.yaml` says so on each).
- `GET /tags` lists only tags with a published post, so no route lists the tags carried only by drafts.
- `web/` is a Next.js 16.5.3 app with a generated client in `web/src/api/gen/` (`@hey-api/openapi-ts` 0.99.0 with its Next.js client), a drift test, a wrapper (`src/api/posts.ts`) that maps each API answer to a result or a throw, Playwright page tests against a fake API, and Next's lint rules scoped to `web/**` in the root `eslint.config.js`. The add-web-app design explains each.
- `next dev` and `next start` listen on `0.0.0.0` unless `-H` is given, and read the port from `PORT` (`next start --help`).

Checked in explore (2026-12-28), in a scratch worktree of `main` at 6042dc7 with the client moved to `packages/api-client` (§1):

- The drift test passes with the generator config in the package: the output is byte for byte the committed one.
- `tsc` passes in the package and in `web/`; `vitest` passes in both (2 and 43 tests); `next build` of `web/` succeeds; all 41 web page tests pass; `eslint .` is clean with the ignore moved. No `transpilePackages` was needed: Next's docs (`next-config-js/transpilePackages.md`, 16.5.3) say Turbopack compiles workspace packages automatically.
- `en-GB` with `month: 'short'` writes September as `Sept` (ICU's current data). Accepted.

Checked in the plan review (2026-12-28), with `next start` and `PORT=3299`:

| Probe | Without `-H` | With `-H 127.0.0.1` |
|---|---|---|
| `127.0.0.1` | connected | connected |
| `::1` | connected | `ECONNREFUSED` |
| the machine's LAN IPv4 addresses | connected | `ECONNREFUSED` |

Without `-H`, Next binds a dual-stack wildcard, so `[::1]` tells a loopback-only bind from a wildcard one on macOS and on Linux runners. (`127.0.0.2` times out either way on macOS, so it proves nothing.) The review also found that under `Referrer-Policy: no-referrer` Chromium sends `Origin: null` on a plain `<form method=post>`, and Next 16.5.3's Server Action handler then refuses the request (`action-handler.js`: host `'null'` doesn't match `Host`); `same-origin` keeps the real `Origin`.

## Goals / Non-Goals

**Goals:**
- The owner can find any post by status, tag and date order, on a laptop or a phone, without JavaScript.
- One generated client for both apps, with one drift check.
- The studio can't be reached from another machine while the API has no login.

**Non-Goals:**
- A component library or shared UI package.
- Any write action.

## Decisions

### 1. The shared client: `packages/api-client`, TypeScript source, no build

```
packages/api-client/
  package.json          name @mandrii/api-client, private; exports "." and "./client"; scripts api-client, typecheck, test
  tsconfig.json         extends ../../tsconfig.base.json; bundler resolution, DOM lib (fetch, Request types)
  openapi-ts.config.ts  moved from web/; input ../../api/openapi.yaml, output ./src/gen
  vitest.config.ts
  src/gen/              moved from web/src/api/gen, still committed and never edited
  src/gen.test.ts       the drift and import-style tests, moved from web/
  README.md             regenerate with `npm run api-client -w @mandrii/api-client`
```

- `exports` point at the generated `.ts` files (`./src/gen/index.ts`, `./src/gen/client/index.ts`). Consumers are Next apps and Vitest, which compile TypeScript, so a `dist/` build would only add a step and a way to be stale. This is the common "internal package" pattern for workspaces; the cost is that only TypeScript-aware tools can import it, which is all we have.
- `@hey-api/openapi-ts` (exactly 0.99.0) moves to the package's dev dependencies. The root `overrides` are keyed by the generator's own packages, so they apply unchanged.
- `output.tsConfigPath` names the package's `tsconfig.json`, which uses bundler resolution, so the extensionless imports stay (add-web-app design §2 explains why NodeNext would break `next build`).
- `web/` depends on `@mandrii/api-client` and imports `@mandrii/api-client` and `@mandrii/api-client/client` instead of `./gen`. `web/src/api/posts.ts` (its cache rules) stays in `web/`: it's the site's, not the client's.
- Root `workspaces` becomes `["api", "web", "packages/*", "studio"]`.

- Over a copy of the client in each app: two drift tests and two regenerations per contract change.
- Over a built package (`tsc` to `dist/`): a build step before every typecheck, test and dev run, for no consumer that needs JavaScript.

### 2. The `studio/` workspace

```
studio/
  package.json          dev, build, start, typecheck, test; next, react, react-dom, @mandrii/api-client
  next.config.ts        poweredByHeader: false, headers()
  tsconfig.json         as web/'s
  vitest.config.ts      include: src/**/*.test.ts; TZ America/Los_Angeles
  playwright.config.ts  testDir: e2e
  PRODUCT.md            product facts for Impeccable
  src/
    proxy.ts            the Host check (§2)
    app/                layout.tsx, page.tsx, not-found.tsx, error.tsx, *.module.css
    api/posts.ts        the one call the list makes (§3)
    list/query.ts       reading the address and building links (§4)
    format/date.ts      London date and time
  e2e/                  Playwright tests, the fake API and its fixtures
```

Versions are the ones `web/` pins: `next` 16.5.3, `react` and `react-dom` ^19.3.1, `@types/react`, `@types/react-dom`, `@types/node`, `vitest` and `@playwright/test` 1.66.1. Playwright must stay the same version in both apps: CI installs the Chromium build of one version (ci spec).

**Listening.** The package is `@mandrii/studio` (as `web/` is `@mandrii/web`); `-w studio` works by path. `dev` is `next dev -H 127.0.0.1 -p ${PORT:-3002}` and `start` is `next start -H 127.0.0.1 -p ${PORT:-3002}`. npm runs scripts with `sh` on macOS and Linux, which expands the default; Windows isn't a target. 3002 keeps clear of the API (3000) and the site's dev server (3001 in `web/README.md`). The page tests start their servers through `npm run start` with `PORT` set, so the tested command is the real one (§7).

- Over relying on the README to say `-H 127.0.0.1`: one forgotten flag exposes unauthenticated write routes (later) to the network.
- Over a check in the app that refuses clients not on loopback: the binding already refuses them, with less code.

`studio/README.md` says to open `http://127.0.0.1:3002`: `localhost` can resolve to `::1`, which the bind refuses.

**DNS rebinding.** Binding to 127.0.0.1 stops other machines, not a web page open in the owner's browser: its domain can be re-pointed at 127.0.0.1, and its scripts then read `http://evil.example:3002/` as their own origin, drafts included. `next start` doesn't check `Host`. So `src/proxy.ts` (Next 16's name for middleware), with no `matcher` so it runs on every request, answers 421 Misdirected Request in plain text unless the `Host` header's name, without the port, is `127.0.0.1` or `localhost`. Rebinding traffic comes from loopback, so only the `Host` check stops it. The API on 127.0.0.1:3000 has the same exposure today, with write routes; that is outside this change and goes to the backlog. When the studio is deployed, the allowed name becomes its configured host name.

- Over checking only the port, or allowing any `Host` with a loopback IP: an attacker's domain carries the same port and connects over loopback.

### 3. Calling the API

`src/api/posts.ts` wraps `listStudioPosts` from the generated client, in the same shape as `web/src/api/posts.ts`: a factory taking `baseUrl` (from `API_URL`, trailing `/` dropped), an optional `fetch` and timeout (tests), returning `listPosts(query)`.

| API answer | Result |
|---|---|
| 200 | `{ kind: 'page', page }` |
| 400, when the query had a cursor | `{ kind: 'rejected-cursor' }` |
| anything else, a 400 without a cursor, a network error, a timeout (8 s), a 200 that isn't JSON, no `API_URL` | throws; the message names the request and status, never the problem `detail` |

- Every call passes `cache: 'no-store'` and nothing is wrapped in `unstable_cache`: the owner must see an edit at once, and one person's traffic costs nothing. Reading `searchParams` already makes the page render per request.
- Only values that differ from the API's defaults are sent (`status` and `tag` when set, `sort` unless `updatedAt`, `order` unless `desc`, `cursor` when set), and never `limit`, so the page size is the API's 20. Leaving defaults out keeps the request equal to what a cursor was issued for in either spelling (the API treats both the same, its spec says), and keeps logs short.
- A 400 without a cursor can only mean the studio sent something the contract forbids, after §4's checks: a bug, so it is an error, not a message.

### 4. Reading the address and building links

`src/list/query.ts` holds two pure functions, unit-tested:

- `readListQuery(searchParams)` returns `{ kind: 'ok', query }` or `{ kind: 'invalid' }`. It reads only `status`, `tag`, `sort`, `order` and `cursor`; any other parameter is ignored (never forwarded: the API would answer 400). Repetition is counted first, empty values included, so `?status=&status=draft` is invalid. A single empty value then counts as not given, because the form's "All" option sends `status=`. A value outside the contract's enum, a tag not matching its pattern (written as plain checks, like `isPossibleSlug` in `web/`, without the nested regex) or over 100 characters, and a cursor over 400 characters are invalid. The cursor's characters aren't checked: `api/README.md` says it is opaque ("don't build or read it"), as `web/` treats it. A mangled cursor gets the API's 400 and so the "no longer works" message with "First page", which suits it better than "isn't valid".
- `listHref(query)` builds `/` plus the non-default values in a fixed order (`status`, `tag`, `sort`, `order`, `cursor`), each URL-encoded. The tag links, the "remove tag" link, "Next page", "First page" and "Clear filters" all come from it, so they can't disagree about what a default is.

The contract's values are repeated here rather than read from the generated types at run time: the generated client has types, not validators. Each enum's allowed values are the keys of an object declared `satisfies Record<Union, true>` with the generated union (for example `ListStudioPostsData['query']['status']` without `undefined`), so a value the contract adds and the studio lacks fails `typecheck`, and so does one the studio has and the contract dropped. A typed array with `satisfies readonly Union[]` would not do this: it rejects wrong entries but not missing ones (checked with TypeScript 6). The tag pattern and length limits have no generated type, so they are kept in step with `api/openapi.yaml` by hand.

### 5. Design brief (Impeccable `shape`)

Recorded from explore (2026-12-28); product facts are in `studio/PRODUCT.md`.

- **Job and audience.** The owner, alone, on a laptop at the desk or a phone on the move, looking for a post to work on: the latest drafts, everything tagged `go`, what was published last. Operate mode: the tool should disappear into the task.
- **Outcome.** The owner finds the post in a few seconds and can trust its state at a glance. Success is a right answer with no second look.
- **Direction.** Familiar product UI: system font stack, one restrained neutral palette with one accent for links and focus, a fixed rem type scale (ratio about 1.125), light and dark through `prefers-color-scheme`. No brand, no decoration, no motion except the browser's own. Status is a word, never colour alone.
- **Structure.** A header with "Mandrii Studio". `h1` "Posts". A filter bar: three labelled native selects (Status, Sort by, Order) and a "Show" button; when a tag filter is on, a line "Tag: `go`" with "Remove tag". Then the list, then a paging nav ("First page", "Next page").
- **The list.** An ordered list, one item per post: line 1 the title link and the status word; line 2 the date (labelled after the sort) and the tag links. The same markup on every width: items wrap naturally, so a phone needs no separate layout. A real `<table>` was considered: denser on a laptop, but on a phone it either scrolls sideways or needs its rows restyled as blocks, which in several browsers drops the table's semantics unless ARIA roles are put back by hand. Two lines per post is compact enough for 20 posts.
- **States.** Loading: none to design; the server sends the finished page. Empty: "No posts yet." with no filters; "No posts match these filters." with "Clear filters". Bad link: "This link isn't valid." with "Show all posts". Stale page link: "This page link no longer works." with "First page". Error and 404 pages: one sentence and "Back to posts".
- **Phone.** This change runs only on the laptop's loopback, so no phone can open it yet. The phone-width layout and its test prepare for the deployed, signed-in studio; until then it is checked in a 375-pixel browser window.
- **Ranges.** Titles up to 200 characters (posts spec) wrap, never truncate; up to 5 tags per post wrap onto the next line; 0 to 20 posts per page.
- **Touch and keyboard.** Every control is native, so focus, keyboard and screen readers work by default; focus stays visible; targets at least 44 px tall on narrow screens.

### 6. No headless UI library yet

| | Radix UI Primitives | React Aria Components | Base UI |
|---|---|---|---|
| Package | one per component (`@radix-ui/react-select` 2.5.3) | `react-aria-components` 1.23.0 | `@base-ui/react` 1.10.0 |
| Made by | WorkOS | Adobe | MUI, with people from Radix |
| Strength | widely used, small per-component installs | the most complete accessibility and internationalisation (date and number fields, locales) | one package, stable 1.x, styling left to us |
| What it needs | client components (`'use client'`) and JavaScript for the controls | the same | the same |

What this page needs (a form, three selects, links, a list) native HTML already does accessibly, on phones with the system's own pickers, and without JavaScript. Each library would add a client bundle and an API to learn for no gain here. The real comparison is the editor's: a tag combobox, a delete confirmation and save feedback are where these libraries earn their place. That change compares them again against `<dialog>` and a plain `<datalist>`.

### 7. Pages and status codes

- `layout.tsx`: `<html lang="en">`, the header, `metadata.title` template `%s · Mandrii Studio` (default `Mandrii Studio`); the list's title is `Posts`.
- `page.tsx` reads `searchParams`, runs `readListQuery`, and renders the "isn't valid" message without calling the API when it's invalid. Otherwise it calls `listPosts` and renders the page or the "no longer works" message. Both messages are part of the page with status 200, so they show without JavaScript; a 404 would hide them until hydration (ADR-004, consequences), and status codes matter little to the owner.
- `not-found.tsx` and `error.tsx` as in `web/`: status 404 and 500 in the first response, text after hydration. `error.tsx` is a Client Component, as Next requires, and shows nothing from the error.
- `next.config.ts`: `poweredByHeader: false`; `headers()` sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and `X-Frame-Options: DENY` on every path. The studio's addresses carry the owner's filters and, once deployed, its host name, so no referrer leaves the studio (stricter than the site's `strict-origin-when-cross-origin`). Not `no-referrer`: it makes Chromium send `Origin: null` on plain form posts, which the editor's Server Action forms would need (Context). `DENY` stops another page framing the studio before it has write actions to click. The same `agentRules: false` and `experimental.agentUpgrade: false` as `web/`, so `next dev` writes no `studio/AGENTS.md`.
- Dates: `Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/London' })` gives `27 Dec 2026, 23:30`. The label follows `sort`: "Updated", "Created" or "First published" (an unpublished post keeps its date, so a draft next to "Published 1 Jan" would contradict its status); a null `publishedAt` gives "Not published".

### 8. Tests

- **Vitest** (`src/**/*.test.ts`): `readListQuery` and `listHref` (each rule in §4), the date format (winter, summer, with `TZ=America/Los_Angeles`), and the wrapper with a recording fake `fetch` (each row of §3's table, the query it sends, `cache: 'no-store'`, no `detail` in thrown messages).
- **Playwright**, against the production build. `playwright.config.ts` starts:

| Process | Port | Serves |
|---|---|---|
| fake API | 4020 | `GET /studio/posts` from typed fixtures; under `/empty`, no posts |
| `npm run start`, `PORT=3200`, `API_URL` → 4020 | 3200 | most tests |
| `npm run start`, `PORT=3201`, `API_URL` → 4020`/empty` | 3201 | the empty list |
| `npm run start`, `PORT=3202`, `API_URL` → 4029 (nothing listens) | 3202 | the unreachable API |

- The fake API guards what the studio sends, more strictly than the API: only the five parameters, each at most once, values from the contract, else 400. It also rejects `limit`, which the API accepts, because the studio never sends it. So a test that passes proves the studio sent a valid request of the expected shape. It records each request (method, path, query) at `GET /__requests`. It doesn't filter or sort: it answers canned pages keyed by the query string the studio is expected to send (as `web/`'s fake keys pages by cursor), and any other valid query gets an empty page. Pages list posts in an order no sort would give, so a test proves the studio keeps the API's order. `tag=boom` answers 500 with a secret `detail`; `cursor=stale` answers 400; one cursor has `+`, `/` and `=` (outside the contract, as in `web/`; the studio doesn't check a cursor's characters, so the encoding can be tested). Fixtures are typed with `satisfies StudioPostPage` from `@mandrii/api-client`.
- The studio caches nothing, so the fake API's state never matters and tests can run in any order; the suite still uses one worker because tests read the shared request log. Each test that counts requests uses a query no other test sends.
- Successful pages are checked in a context with JavaScript turned off, as in `web/`. The 404 and error pages are checked with JavaScript on for their text, and with `request.get` for the status and for the absence of `detail` and stack traces.
- **Binding.** One test connects to the 3200 server on `127.0.0.1` (200), and on `::1` and every non-internal IPv4 address of the machine (`os.networkInterfaces()`), expecting exactly `ECONNREFUSED` on each. `::1` exists on macOS and Linux runners, so the test always runs: there is no skip, and a missing `::1` fails on the wrong error code instead of passing. A Vitest test checks that both `dev` and `start` in `studio/package.json` carry `-H 127.0.0.1` and `${PORT:-3002}`, since only `start` is exercised by the page tests.
- **Host check.** A `request.get` with `Host: evil.example:3200` gets 421 with the security headers and records no API request; `localhost` and `127.0.0.1` get 200. If `next.config.ts` headers don't reach a response the proxy builds itself, the proxy sets them on its 421.
- **Phone width.** One test at 375 × 812 with a fixture whose title has a 60-character word with no break and 5 tags checks `document.documentElement.scrollWidth <= innerWidth` and that each post's title, status, date and tags are visible. Without `overflow-wrap: anywhere` the long word overflows, so the test can go red.
- **Freshness** is a characterization test: reading `searchParams` already renders per request and Next 16 doesn't cache `fetch` by default, so removing `cache: 'no-store'` leaves it green. It is proven able to fail by wrapping the call in `unstable_cache`, which keeps the first answer.

### 9. Lint, CI and the detector

- `eslint.config.js`: the Next block's `files` becomes `['web/**/*.{ts,tsx}', 'studio/**/*.{ts,tsx}']` and `settings.next.rootDir` `['web/', 'studio/']` (an array is supported: `get-root-dirs.js` in `@next/eslint-plugin-next` 16.5.3). Ignores add `studio/.next/`, `studio/next-env.d.ts`, the studio's Playwright output, and move `web/src/api/gen/` to `packages/api-client/src/gen/`. A lint probe in task 2.2 proves the rules run on `studio/`.
- CI: no workflow change. `npm test`, `npm run typecheck` and `eslint .` reach the new workspaces through the root scripts; Chromium is already installed. The last run on `main` took about 4 minutes of the 10-minute limit; the studio adds one `next build` and a short page-test run. The PR's first CI run records the real time (finishing step).
- Impeccable has no hook in Kiro, so `.agents/skills/impeccable/scripts/impeccable detect --json --changed` runs by hand on the changed pages before `requesting-code-review` (task 5.2). Its findings are fixed or answered in the review, and its summary goes into the PR description when the PR is opened (finishing step).

## TDD exceptions

These tasks change setup, move code or add test harnesses, with no behaviour of their own:

- 1.1, moving the client: a refactor that keeps every assertion. The drift test, the 43 web unit tests and the 41 page tests guard it; the drift test is proven able to fail after the move.
- 2.1, the bare `studio/` workspace; 2.2, the lint config (checked with a probe); 2.3, the Playwright harness and fake API (checked by a smoke test and a fixture type break).
- 4.6's freshness test is a characterization test (§8), proven able to fail with `unstable_cache`.

## Risks / Trade-offs

- [A workspace package that exports TypeScript only works with tools that compile it] → Both consumers do (Next, Vitest, `tsc` with bundler resolution); the spike proved all of them. If something that runs plain Node ever needs it, add a build then.
- [`${PORT:-3002}` needs a POSIX shell] → macOS and Linux only; Windows isn't used.
- [The binding test can't run on a machine with only a loopback address] → It fails in CI rather than skipping, and the package-script test covers the flag everywhere.
- [The studio's checks duplicate the contract's enums and patterns] → The enums are exhaustive against the generated unions (§4), so a changed enum fails `typecheck`. The tag pattern, the length limits and the fake API's checks are kept in step with `api/openapi.yaml` by hand; a drift shows up as a 400 from the real API (the end-to-end walk in task 5.2) or as a wrong "isn't valid".
- [Error and 404 text needs JavaScript (Next streams it)] → Same as `web/` and accepted in ADR-004; the bad-link and stale-link messages are normal page content and work without it.
- [Playwright and Next pinned in two workspaces can drift apart] → A mismatch fails CI loudly (`npx playwright install` installs one version's browser); Dependabot's grouped PR bumps both together.
- [`/posts/{id}` links lead to a 404 until the editor exists] → The studio is local and used by the owner only, who knows; the next change builds the page.

## Migration Plan

None. Nothing is deployed; `web/` behaves the same. Rollback is reverting the change.
