# Design

## Context

See proposal.md for why, and ADR-004 for why Next.js and why two apps. The current state that shapes the approach:

- The API's public routes are `GET /posts` (paged by an opaque `cursor`, `limit` as a string, `nextCursor` null on the last page; an unknown query parameter, a repeated one or an empty `cursor` get 400), `GET /posts/{slug}` (404 problem+json for drafts, unknown and malformed slugs; 414 for a slug over 100 characters) and the tag routes. They are described in `api/openapi.yaml`, which `npm test` keeps equal to the code.
- The repo is an npm workspaces monorepo on Node 26 and TypeScript 6.0, with one root ESLint flat config (`eslint.config.js`: type-aware typescript-eslint and SonarJS) run as `eslint .`, Vitest 5 in `api/`, and a CI job that runs `npm ci`, lint, typecheck and `npm test` within 10 minutes, plus a `dependency-review` check that fails on moderate or worse advisories in runtime and development dependencies.
- The production host isn't chosen. Nothing in this change deploys.

Checked in explore and in the plan review (2026-12-28), with Next 16.5.3 builds in scratch:

- **Next 16.5.3** declares `node >=20.9.0`; `eslint-config-next` 16.5.3 allows TypeScript `>=4.8.4 <6.1.0` and ESLint `>=9`. Installing it with ESLint 10 prints three "overriding peer dependency" warnings (its React, import and a11y plugins still declare ESLint `^9`) and works. No new package declares an install script (only `esbuild` and `fsevents`, which `allowScripts` already blocks).
- **Next 16 caching** (nextjs.org docs, fetch and caching pages): without Cache Components, `fetch` isn't cached unless asked; `fetch(url, { next: { revalidate: 60, tags } })` caches the response and, after 60 s, serves it stale while refreshing in the background. Error responses (400, 404, 500) are not cached. The data cache is per server instance, in memory plus `.next/cache/fetch-cache` on disk, and survives a `next start` restart (nextjs.org self-hosting guide; reproduced). Reading `searchParams` makes a page render per request. `params` and `searchParams` are Promises.
- **Error pages need JavaScript for their text.** With `notFound()` or a thrown error in a page, the status code is right (404, 500) but the server HTML body holds only scripts; the 404 or error page's text is in the React payload and shows after hydration. That holds for a normal and a bot user agent, and with or without `generateMetadata`. An unmatched route (`/zzz`) does render its 404 text in HTML. Accepted for now (backlog: find out why, and whether a non-streamed 404 is possible).
- **A malformed percent-escape** in the path (`/posts/%E0%A4%A`) gets a 500 from Next itself before any page code runs. Framework behaviour, not promised by the spec; backlog.
- **Testing** (nextjs.org Vitest guide): Vitest can't render async Server Components; the guide points to end-to-end tests for them.

## Goals / Non-Goals

**Goals:**
- The public pages work end to end against the contract, tested in a real browser against a production build.
- Nothing in `web/` hand-writes an API type.

**Non-Goals:**
- Visual design. Plain CSS Modules, readable and accessible, nothing more.
- Static generation at build time. `next build` must not need the API.
- Deploy readiness (standalone output, Docker). The deploy change does that.

## Decisions

### 1. The `web/` workspace

The tree shows the finished state; tasks add each setting with its test (for example `next.config.ts` starts empty in 1.1).

```
web/
  package.json            scripts: dev, build, start, typecheck, test, api-client
  next.config.ts          poweredByHeader: false, headers(), htmlLimitedBots (§6)
  tsconfig.json           extends ../tsconfig.base.json; jsx, bundler resolution, DOM lib, Next plugin
  openapi-ts.config.ts    the generator's config
  vitest.config.ts        include: src/**/*.test.ts
  playwright.config.ts    testDir: e2e
  src/
    app/                  layout.tsx, page.tsx, posts/[slug]/page.tsx, not-found.tsx, error.tsx, *.module.css
    api/gen/              generated, committed, never edited
    api/posts.ts          the two calls the pages make (§3)
    format/               small pure helpers: the date format, the cursor check
    markdown/post-body.tsx
  e2e/                    Playwright tests, the fake API and its fixtures
```

- Root `package.json` adds `web` to `workspaces`, so the root `typecheck` and `test` scripts reach it.
- `web/package.json` declares its own test tooling: `vitest` and `@types/node` at the versions `api/` already uses, rather than relying on hoisting from a sibling workspace.
- `web/tsconfig.json` is written as `next build` leaves it (Next adds its generated type paths and `resolveJsonModule`), so a build doesn't dirty the tree. Its `include` covers `src/`, `e2e/` and the root config files, because type-aware lint (`projectService`) needs every linted file in a project. `allowImportingTsExtensions` is on (the base config already has `noEmit`), so `e2e/` can import `./fixtures.ts` when Node runs it with type stripping.
- `next-env.d.ts` is generated, so it is gitignored and lint-ignored. `typecheck` runs `next typegen` (ships in 16.5) and then `tsc --noEmit`, so route types exist on a clean checkout. Task 1.1 confirms it and records it in `web/README.md`.
- No `output: 'standalone'`: `next start` with it prints a warning, and nothing deploys here. The deploy change adds it and checks where the server lands.

### 2. The generated client: `@hey-api/openapi-ts` with its Next.js client

`openapi-ts.config.ts` reads `../api/openapi.yaml` and writes `src/api/gen/` with the plugins `@hey-api/client-next`, `@hey-api/typescript` and `@hey-api/sdk` (plugin names in the generator; not separate packages). `npm run api-client -w web` regenerates it. The output is committed.

The explore spike generated from the real `api/openapi.yaml` (0.99.0, TypeScript 6.0.3, strict and `noUncheckedIndexedAccess`):

- Generation succeeds and `tsc` passes. Two runs give identical output (`diff -r` clean). The output is self-contained, 104 KB, with no runtime dependency.
- `listPosts`, `getPost` and the other 12 operations come out as named functions with typed `data` (`PostPage`, `PublicPost`) and typed `error` (`Problem`). `query.limit` is a `string`, matching the wire; passing `20` is a type error. Path parameters are passed through `encodeURIComponent`.
- **The default fetch client drops Next's options.** It builds a `Request` and calls `fetch(request)`, so `next: { revalidate, tags }` never reaches `fetch`, and its types say `next?: never` with a pointer to the Next.js client. With `@hey-api/client-next` it calls `fetch(url, init)` and the spike's recording `fetch` received `{"revalidate":60,"tags":["posts"]}`. So the Next.js client is the one to use.
- **The generator picks its import style from a tsconfig it finds by walking up from its own install directory**, not from `web/` (`findTsConfigPath(__dirname)` in `@hey-api/shared`). Installed in the root `node_modules`, it can find `tsconfig.base.json` (`module: NodeNext`) and then writes `./client.gen.js` imports: `tsc` passes, but `next build` fails with `Can't resolve './client.gen.js'` (reproduced in the plan review). So `openapi-ts.config.ts` sets `output.module.extension: null` (extensionless imports, which bundler resolution needs) and `output.tsConfigPath` to `web/tsconfig.json`. Checked in scratch: the output imports `./client.gen`, and `tsc` and `next build` pass. A Vitest test asserts that no generated file imports a relative path ending in `.js`, so a config change that brings them back fails `npm test` before any page needs the client.

Pinned to exactly `0.99.0`: it's pre-1.0, and a release can change the generated source without an API change. Dependabot keeps it out of the grouped minor/patch PR (`exclude-patterns`), so an upgrade arrives as its own PR with its generated-code diff.

**Advisories.** 0.99.0 pins `cross-spawn` 7.0.6 and `semver` 7.8.4 (in `@hey-api/shared`) and `js-yaml` 4.2.0 (in `@hey-api/json-schema-ref-parser`), which `npm audit` reports as 2 critical, 3 high and 1 moderate (Windows command injection, ReDoS, quadratic YAML parsing). Root `package.json` `overrides`, scoped to those two packages, raise them to `7.1.2`, `7.8.6` and `4.3.3`, the patched releases of the same majors. Checked in scratch on a copy of this lockfile: `npm audit` then finds 0 vulnerabilities and the generator still builds the client from `api/openapi.yaml`. The overrides are removed when a generator release ships fixed versions; a comment beside them says so.

The drift check is a Vitest test in `web/` that generates into a temporary directory with the same config and compares the set of files and each file's content with `src/api/gen/`, failing with the regenerate command, like the API's contract test. A missing `src/api/gen/` counts as an empty file set, so the first run fails on the comparison, not on `ENOENT`.

- Over `openapi-typescript` (types) plus `openapi-fetch`: smaller and the most common pairing, but `openapi-typescript` 7.13.0 fails to install here (`ERESOLVE ... peer typescript@"^5.x"`), its README says it is "in maintenance mode", and the TypeScript 6 pull request (#2774) is unmerged.
- Over downgrading to 0.90.10 (what `npm audit fix --force` offers): a breaking change, and older.
- Over types only plus a hand-written `fetch` wrapper: the fallback if the Next client ever stops passing options through. The spike shows it isn't needed.
- Over importing the API's TypeBox schemas: services talk only through the contract (`openspec/config.yaml`).

### 3. Two calls, and what each API answer means for a page

`src/api/posts.ts` wraps the generated functions, so pages never handle raw responses. `@hey-api/client-next` doesn't throw: a network error comes back as `{ error, response: undefined }`, and a 200 whose body isn't JSON as an `error` with `response.ok` true. The wrapper decides from `response` and `error` together, and anything it doesn't map below throws:

| Call | API answer | Result for the page |
|---|---|---|
| `listPublishedPosts(cursor?)` | 200 | the page of posts |
| | 400 (only with a cursor) | not found: the page calls `notFound()` |
| | anything else, or a network error | throws, so `error.tsx` renders with status 500 |
| `getPublishedPost(slug)` | 200 | the post |
| | 404 or 414 | not found |
| | anything else, or a network error | throws |

The home page reads only `cursor` from `searchParams`, through a pure helper (`readCursor`) that returns "first page" when it is absent, the string when it is one non-empty value, and "invalid" when it is empty or repeated; "invalid" calls `notFound()` without calling the API. Other parameters are never forwarded, because the API answers 400 to unknown ones and shared links carry tracking parameters.

**Caching the result, not the response** (changed after the PR review). The first version passed `next: { revalidate: 60, tags }` to `fetch`. Next's fetch cache stores only status 200 responses (`patch-fetch.js`: `res.status === 200`), so once a cached post was unpublished, every background refresh got a 404 that was never stored, and the old post was served indefinitely, also across restarts (the entry is on disk). Now the API calls are uncached, and `postsApi()` wraps each in `unstable_cache` (from `next/cache`) with `revalidate: 60` and the same tags (`posts`, and `post:{slug}` for one post). The cached value is the wrapper's result, so a 404 caches `null` and replaces the post; a 500, a timeout or a network error throws, which leaves the stale result in place, as the spec asks. React's `cache()` around it keeps the page and `generateMetadata` to one call per request. Next 16 recommends Cache Components and `use cache` instead, but that mode changes every page's rendering model; `unstable_cache` is the smaller change for now (backlog: Cache Components). Instant invalidation can still be added later by tag. The base URL comes from `API_URL`, a server-only variable read when a request runs (a trailing `/` is dropped, since the client appends `/posts`); if it's missing the call throws, which becomes the error page, and the message names the variable; Next logs thrown errors on the server. The wrapper's thrown messages never include the API's problem `detail`, and nothing from an error is shown on a page. No extra logging is added in this change.

A 200 is trusted to have the documented shape: there is no runtime validation. The contract is checked in the API's tests, and the generated types and typed fixtures check the site's side. Full validation would need generated validators or a hand-written schema check; not worth it for one API owned by the same person.

Each API call has an 8-second timeout (`AbortSignal.timeout`), so a hung API can't hold a render for the runtime's much longer default; a timeout throws like a network error. A cursor longer than the API's 400-character limit is treated as invalid, like an empty one.

These are unit-tested with Vitest. `posts.ts` exports functions that take the generated client's options (`baseUrl`, `fetch`) from one small factory, so tests pass a recording fake `fetch` and a base URL; the pages use the factory's default, which reads `API_URL`. The tests check each status's result and the `next` options passed.

### 4. Rendering: per request, data cached

No page uses `generateStaticParams` or build-time data, so `next build` never calls the API and the built app can point at any API through `API_URL`. Each page reads `params` or `searchParams`, so it renders per request; the API responses behind it are cached by Next's data cache for 60 seconds (§3). One self-hosted instance with a writable, persistent `.next/cache` needs no cache handler; the deploy change has to provide that.

There is no `loading.tsx` and no `<Suspense>` around the data. With a loading boundary, Next can send the page's start with status 200 before the data fails, and then the 404 or 500 status in the spec would be lost. Awaiting the data at the top of the page keeps the status honest; the cost is no streamed skeleton, which pages this small don't need.

### 5. Markdown

`post-body.tsx` renders the body with `react-markdown` and `remark-gfm` in a Server Component (no `'use client'`, no JavaScript sent for it):

- `skipHtml` is set, and `rehype-raw` is not installed. Without `skipHtml`, React would already escape raw HTML and show it as literal text (`<script>alert(1)</script>` visible on the page); with it, the HTML is dropped and its inner text stays (`hi <b>bold</b> end` reads `hi bold end`). Checked in scratch with 10.1.0.
- The default `urlTransform` stays. It turns `javascript:`, `data:`, `tel:` and other unsafe URLs into an empty string, and keeps `http:`, `https:` and `mailto:`.
- `components.a` renders a link with an empty or missing `href` as its text in a `<span>`, because `<a href="">` would link to the current page.
- `components.a` passes every other property through (ids, `aria-*`, `data-footnote-*`, classes) except react-markdown's internal `node`, so GFM footnotes keep their reference ids, backlink targets and accessible names. `posts.module.css` gives the generated `sr-only` class (the footnotes heading) its visually-hidden rule.
- `components.img` renders the image's alt text in a `<span>`, so no `img` element, no request and no React 19 image preload. Images wait for their own decision.
- `components` maps `h1`→`h2`, `h2`→`h3`, `h3`→`h4`, `h4`→`h5`, `h5`→`h6`, and `h6` stays `h6`, so the post's title stays the page's only `h1` and the outline keeps its shape.

`react-markdown` builds React elements and never uses `dangerouslySetInnerHTML`; its README calls it "secure by default". A 100 000-character body is parsed per render, but the data cache and low traffic keep that cheap.

- Over `markdown-it` or `marked`: both output an HTML string that needs `dangerouslySetInnerHTML`, and `marked` doesn't sanitize at all.

### 6. Pages and headers

- `layout.tsx`: `<html lang="en">`, the site name linking to `/`, and `metadata` with the title template `%s · Mandrii` (default `Mandrii`).
- `page.tsx` (`/`): `h1` "Posts", one list item per post with the title link, `<time dateTime={publishedAt}>` and the tag names, then the "Older posts" link when `nextCursor` isn't null; "No posts yet." when the list is empty.
- `posts/[slug]/page.tsx`: the title as `h1`, the date and tags, the body, a link back to `/`. `generateMetadata` calls the same `getPublishedPost`; React's `cache()` around it (§3) makes one call per request, so the API is called once; it sets `title` (so `<title>` is `Hello world · Mandrii`), `openGraph.title` (the title alone), `openGraph.type: 'article'` and `openGraph.publishedTime`.
- Links are built with `encodeURIComponent`: `/posts/${encodeURIComponent(slug)}` and `/?cursor=${encodeURIComponent(nextCursor)}`. The contract limits both to URL-safe characters (the cursor pattern is `^[A-Za-z0-9_-]+$`), so this is defensive: the cursor is opaque to the site, and a future encoding change in the API must not break paging silently.
- Dates show as `27 December 2026`, formatted by a pure helper with `Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Europe/London' })`: the author's calendar day, whatever the server's time zone. The helper has Vitest tests for a winter and a summer date near midnight.
- `not-found.tsx` and `error.tsx` (a Client Component, as Next requires) show a short message and a link home, and nothing from the error. Their text shows after hydration (Context).
- `next.config.ts` sets `htmlLimitedBots: /.*/`. By default Next streams metadata for user agents not on its list of HTML-limited bots, and on a cache miss `<title>` and `og:*` then land in `<body>`, not `<head>` (reproduced: a `HeadlessChrome` agent got them in `<body>` on the first request, in `<head>` on the second). Threads, Substack, `meta-externalagent` and Bluesky aren't on the list, and a freshly shared post is a cache miss. The pages already await their data before rendering, so blocking metadata costs nothing (https://nextjs.org/docs/app/api-reference/config/next-config-js/htmlLimitedBots).
- `next.config.ts` also sets `poweredByHeader: false` and, through `headers()` for every path, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. A Content-Security-Policy needs per-request nonces in Next; backlog.
- Tags are plain text: tag pages are out of scope.

### 7. Page tests: Playwright, a built app and a fake API

`npm test -w web` runs `vitest run`, then `next build`, then `playwright test`. Each `next start` server's `webServer.command` first runs `e2e/clear-fetch-cache.ts`, which deletes `.next/cache/fetch-cache`, so no earlier run's data is cached, also when one test file is rerun on its own. No server takes requests until all are ready, so the deletes can't race a test. Playwright's `webServer` starts:

| Process | Port | Serves |
|---|---|---|
| fake API | 4010 | under `/`: two posts per page over two pages, a Markdown post, a 404 slug, a 414 for slugs over 100 characters, a cursor that returns 400, one that returns 500, a cursor with `+`, `/` and `=`, and probes used only by the cache tests; under `/empty`: no posts |
| `next start`, `API_URL` → `http://127.0.0.1:4010` | 3100 | most tests |
| `next start`, `API_URL` → `http://127.0.0.1:4010/empty` | 3101 | the empty list |
| `next start`, `API_URL` → port 4019 (nothing listens) | 3102 | the unreachable API |

- Each server is ready when its output matches a pattern (`wait: { stdout: /.../ }`: the fake API prints its port, `next start` prints "Ready in"; checked with 1.66.1), not by polling a URL, because the 3102 server answers 500 on every page. `reuseExistingServer: false`, `workers: 1`, `fullyParallel: false`, Chromium only, all servers on `127.0.0.1`, each with its own `env`. Tests for 3101 and 3102 set `test.use({ baseURL })` in their own file.
- If the generated client doesn't keep a path in `baseUrl` (`/empty`), task 3.1 falls back to a second fake API port; it checks this first.
- The fake API is a small Node `http` server in `e2e/fake-api.ts`, run by Node 26's built-in type stripping. Its fixtures are declared `satisfies PostPage` and `satisfies PublicPost` with `import type` from `src/api/gen/`, so a contract change that breaks them fails `typecheck`. It records every request's method, path and query and exposes them at `GET /__requests` (that route isn't recorded). Every scenario is chosen by URL or by server, never by changing the fake API's state between tests, because the data cache would serve the earlier answer.
- **Which response a test reads.** Successful pages are checked in a browser context with JavaScript disabled, by what is visible (headings, body text) and by the `<head>` (title, Open Graph tags): text that is only inside the React payload's inline script doesn't count. The 404 and error pages are checked with JavaScript on: status from `page.goto()`, text after hydration. A raw `request.get()` is used only for status codes, headers, and to check that no `detail`, error message or stack appears anywhere in an error response.
- **Cache tests are isolated.** Each uses a cursor or slug that no other test requests and no page links to (so link prefetching can't touch it), counts requests for that probe's path, and asserts exact counts: one after the first load, still one after the second.
- **Metadata tests use `request.get` with a crawler user agent that isn't on Next's list**, on a slug no other test requests, so the request is a cache miss and the `<head>` check doesn't depend on test order.
- **Element checks are scoped to the post body's container** (`article`), because the page itself carries Next's scripts.
- One production build, tested as `next start`. No `next dev` mode for the suite: Next refuses a second `next dev` in one directory, and dev differs in caching and error pages.
- Vitest's `include` is `src/**/*.test.ts` and Playwright's `testDir` is `e2e`, so neither picks up the other's files.

- Over a real API and database in the page tests: slower, needs seeding through the owner routes, and couples the site's tests to API behaviour that the API's own tests already cover.
- Over Vitest with React Testing Library: can't render the async pages (Next's own guide), and would add `jsdom` and Testing Library for little.

### 8. Lint: one root config

`eslint.config.js` adds `eslint-config-next/core-web-vitals` for `web/**/*.{ts,tsx}`, with `settings.next.rootDir: 'web/'`, raises `@next/next/no-img-element` and `jsx-a11y/alt-text` from warnings to errors there (warnings leave `eslint .` at exit 0, so CI wouldn't enforce them), and ignores `web/.next/`, `web/src/api/gen/`, `web/next-env.d.ts` and Playwright's output. `eslint-config-next` is a root dev dependency, because the root config imports it.

A spike in scratch with this repo's exact config versions showed all three rule families firing on one `web/` file: type-aware typescript-eslint (`require-await`, `no-floating-promises`), SonarJS (`void-use`), Next (`no-img-element`) and accessibility (`jsx-a11y/alt-text`). Without `rootDir`, Next's rule printed "Pages directory cannot be found"; the setting removes that once `web/src/app` exists (the plan review found it also prints while the directory is missing, so task 1.1 adds a bare layout). `sonarjs/void-use` flags `void x` and `void 0`, not `void promise()`.

Standard Next code trips two existing rules, handled in code rather than by turning them off: `sonarjs/prefer-read-only-props` (page and layout props are typed `Readonly<...>`) and `@typescript-eslint/require-await` (`headers()` in `next.config.ts` returns `Promise.resolve([...])` from a plain function).

- Over a separate `eslint` run inside `web/`: two configs to keep in step and a root script that calls both.

### 9. CI

The `checks` job gains one step after `npm ci`: `npx playwright install --with-deps chromium`. A failed install fails the job (ci spec). The job's `env` sets `NEXT_TELEMETRY_DISABLED=1`, so CI builds send no usage data to Vercel; `web/README.md` shows how to turn it off locally (`npx next telemetry disable`). `npm test` then runs the web tests with the rest. Next's build and the page tests should take a few minutes, within the job's 10-minute limit; task 7.1 records the real time.

The browser isn't cached between runs: the download is about 100 MB plus system packages, and Playwright's CI guide advises against caching browsers, since restoring them takes about as long. Revisit if the job nears its time limit.

### 10. The API side

The posts spec gains "A post body is Markdown source". The API already stores the body unchanged; task 1.3 pins that with a test on the owner and public reads, and nothing in the API changes.

## TDD exceptions

These tasks change configuration or generated code with no behaviour of their own, so they have no red test; the owner approves them at plan review:

- 1.1 (workspace setup), 1.2's ESLint config (checked with a lint probe instead), 2.1's generated files (guarded by the drift test, which is run red first), 3.1's Playwright and fake API harness (checked by a typecheck break and by the tests that follow), 6.1 (the CI workflow and Dependabot config; checked by the PR's CI run), and 5.1's raw-response check that a 500 holds no `detail`, message or stack (a characterization test of Next's error boundary, which passes before `error.tsx` exists).

Approved by the owner on 2026-12-28, together with the scoped `overrides` and the versions `@playwright/test` 1.66.1, `vitest` ^5.1.2 and `@types/node` ^26.6.12 in `web/`.

## Risks / Trade-offs

- [`@hey-api/openapi-ts` is pre-1.0, its Next client is less used than `openapi-fetch`, and its pinned dependencies needed overrides] → Pinned exactly, output committed and reviewed, drift checked in `npm test`, overrides scoped and commented. If the Next client breaks, the fallback is its types plus a hand-written `fetch` wrapper (§2).
- [ESLint 10 peer warnings from `eslint-config-next`'s plugins] → Accepted; the spike shows they lint correctly. Dependabot will propose the plugin releases that widen the range.
- [Every page renders per request] → The API data is cached for 60 s; rendering a short page is cheap at this traffic. Static generation can come with on-demand revalidation later.
- [Stale-while-revalidate: after the 60 s, the first requests can still get the old data, and a failing API leaves the old data in place. An unpublished post can stay visible for a while] → Stated in the spec without a fixed bound; instant invalidation by tag is the follow-up, and the studio change is the natural place for it.
- [404 and error pages show their text only with JavaScript] → The status codes are right, which is what crawlers use; backlog item to investigate.
- [A 200 with a body that breaks the contract can fail in an unpredictable way] → Accepted (§3); the contract is tested on the API side.
- [Page tests make `npm test` and CI slower and need a browser] → One build, one browser, one worker; the time is recorded in task 7.1.
- [Async Server Components have no unit tests] → Their logic lives in `src/api/posts.ts` and small pure helpers, which have Vitest tests; the pages themselves have browser tests.
- [The host check of Node 26 is untested by Next's docs, which use Node 24] → The tests and CI run on Node 26 (`.nvmrc`); the deploy change picks the image.

## Migration Plan

None. A new app, nothing deployed. Rollback is reverting the change.

## Open Questions

- The site name and the home page's `h1` ("Mandrii", "Posts") are placeholders until the design work; changing them later changes no requirement's behaviour.
