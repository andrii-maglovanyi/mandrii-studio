# Design

## Context

See proposal.md for why, and ADR-004 for why Next.js and why two apps. The current state that shapes the approach:

- The API's public routes are `GET /posts` (paged by an opaque `cursor`, `limit` as a string, `nextCursor` null on the last page), `GET /posts/{slug}` (404 problem+json for drafts, unknown and malformed slugs) and the tag routes. They are described in `api/openapi.yaml`, which `npm test` keeps equal to the code.
- The repo is an npm workspaces monorepo on Node 26 and TypeScript 6.0, with one root ESLint flat config (`eslint.config.js`: type-aware typescript-eslint and SonarJS) run as `eslint .`, Vitest 5 in `api/`, and a CI job that runs `npm ci`, lint, typecheck and `npm test` within 10 minutes.
- The production host isn't chosen. Nothing in this change deploys.

Checked in explore (2026-12-28):

- **Next 16.5.3** declares `node >=20.9.0`; `eslint-config-next` 16.5.3 allows TypeScript `>=4.8.4 <6.1.0` and ESLint `>=9`. Installing it with ESLint 10 prints three "overriding peer dependency" warnings (its React, import and a11y plugins still declare ESLint `^9`) and works. No package in the tree declares an install script.
- **Next 16 caching** (nextjs.org docs, fetch and caching pages): without Cache Components, `fetch` isn't cached unless asked; `fetch(url, { next: { revalidate: 60, tags } })` caches the response and revalidates it in the background after 60 s (stale-while-revalidate). Reading `searchParams` makes a page render per request. `params` and `searchParams` are Promises.
- **Testing** (nextjs.org Vitest guide): Vitest can't render async Server Components; the guide points to end-to-end tests for them.

## Goals / Non-Goals

**Goals:**
- The public pages work end to end against the contract, tested in a real browser against a production build.
- Nothing in `web/` hand-writes an API type.

**Non-Goals:**
- Visual design. Plain CSS Modules, readable and accessible, nothing more.
- Static generation at build time. `next build` must not need the API.

## Decisions

### 1. The `web/` workspace

```
web/
  package.json            scripts: dev, build, start, typecheck, test, api-client
  next.config.ts          output: 'standalone', outputFileTracingRoot: repo root
  tsconfig.json           extends ../tsconfig.base.json; jsx, bundler resolution, DOM lib, Next plugin
  openapi-ts.config.ts    the generator's config
  playwright.config.ts
  src/
    app/                  layout.tsx, page.tsx, posts/[slug]/page.tsx, not-found.tsx, error.tsx, *.module.css
    api/gen/              generated, committed, never edited
    api/posts.ts          the two calls the pages make (§3)
    markdown/post-body.tsx
  e2e/                    Playwright tests, the fake API and its fixtures
```

- Root `package.json` adds `web` to `workspaces`, so the root `typecheck` and `test` scripts reach it and CI needs no new job.
- `outputFileTracingRoot` points at the repo root: in a workspace, hoisted `node_modules` sit above `web/`, and Next's file tracing misses them otherwise (nextjs.org `output` docs). The standalone server then lands at `.next/standalone/web/server.js`; task 6.2 checks that.
- `typecheck` must type-check route files, whose types Next generates. Task 1.1 settles the exact command (`next typegen` before `tsc --noEmit`, if 16.5 ships it) and records it in `web/README.md`.

### 2. The generated client: `@hey-api/openapi-ts` with its Next.js client

`openapi-ts.config.ts` reads `../api/openapi.yaml` and writes `src/api/gen/` with the plugins `@hey-api/client-next`, `@hey-api/typescript` and `@hey-api/sdk`. `npm run api-client -w web` regenerates it. The output is committed.

The explore spike generated from the real `api/openapi.yaml` (0.99.0, TypeScript 6.0.3, strict and `noUncheckedIndexedAccess`):

- Generation succeeds and `tsc` passes. Two runs give identical output (`diff -r` clean). The output is self-contained, 104 KB, with no runtime dependency.
- `listPosts`, `getPost` and the other 12 operations come out as named functions with typed `data` (`PostPage`, `PublicPost`) and typed `error` (`Problem`). `query.limit` is a `string`, matching the wire; passing `20` is a type error.
- **The default fetch client drops Next's options.** It builds a `Request` and calls `fetch(request)`, so `next: { revalidate, tags }` never reaches `fetch`, and its types say `next?: never` with a pointer to the Next.js client. With `@hey-api/client-next` it calls `fetch(url, init)` and the spike's recording `fetch` received `{"revalidate":60,"tags":["posts"]}`. So the Next.js client is the one to use.
- The generator walks up from its working directory looking for a `tsconfig.json`; `web/tsconfig.json` ends that walk.

Pinned to exactly `0.99.0`: it's pre-1.0, and a release can change the generated source without an API change. An upgrade is then a deliberate commit with its own diff.

The drift check is a Vitest test in `web/` that generates into a temporary directory with the same config and compares every file with `src/api/gen/`, failing with the regenerate command, like the API's contract test.

- Over `openapi-typescript` (types) plus `openapi-fetch`: smaller and the most common pairing, but `openapi-typescript` 7.13.0 fails to install here (`ERESOLVE ... peer typescript@"^5.x"`), its README says it is "in maintenance mode", and the TypeScript 6 pull request (#2774) is unmerged.
- Over types only plus a hand-written `fetch` wrapper: the fallback if the Next client ever stops passing options through. The spike shows it isn't needed.
- Over importing the API's TypeBox schemas: services talk only through the contract (`openspec/config.yaml`).

### 3. Two calls, and what each API answer means for a page

`src/api/posts.ts` wraps the generated functions, so pages never handle raw responses:

| Call | API answer | Result for the page |
|---|---|---|
| `listPublishedPosts(cursor?)` | 200 | the page of posts |
| | 400 (only with a cursor) | not found: the page calls `notFound()` |
| | anything else, or a network error | throws, so `error.tsx` renders with status 500 |
| `getPublishedPost(slug)` | 200 | the post |
| | 404 | not found |
| | anything else, or a network error | throws |

Both pass `next: { revalidate: 60, tags: [...] }` (`posts`, and `post:{slug}` for one post), so instant invalidation can be added later by tag without touching the pages. The base URL comes from `API_URL`, a server-only variable read when a request runs; if it's missing the call throws, which becomes the error page, and the message names the variable in the server log only. Error messages from the API (problem `detail`) are logged, never shown.

These are unit-tested with Vitest through the generated client's `fetch` option: a recording fake `fetch` returns each status, and the tests check the result and the `next` options passed.

### 4. Rendering: per request, data cached

No page uses `generateStaticParams` or build-time data, so `next build` never calls the API and the built app can point at any API through `API_URL`. Each page reads `params` or `searchParams`, so it renders per request; the API responses behind it are cached by Next's data cache for 60 seconds (§3). One self-hosted instance needs no cache handler: the default is in memory plus `.next/cache` on disk.

There is no `loading.tsx` and no `<Suspense>` around the data. With a loading boundary, Next can send the page's start with status 200 before the data fails, and then the 404 or 500 status in the spec would be lost. Awaiting the data at the top of the page keeps the status honest; the cost is no streamed skeleton, which pages this small don't need.

### 5. Markdown

`post-body.tsx` renders the body with `react-markdown` and `remark-gfm` in a Server Component (no `'use client'`, no JavaScript sent for it):

- `skipHtml` is set explicitly, and `rehype-raw` is not installed. Raw HTML in a body is dropped, as a stated rule rather than a library default.
- The default `urlTransform` stays. It turns `javascript:` and other unsafe URLs into empty ones.
- `components` maps `h1` to `h2`, so the post's title stays the page's only `h1`.

`react-markdown` builds React elements and never uses `dangerouslySetInnerHTML`; its README calls it "secure by default". A 100 000-character body is parsed per render, but the data cache and low traffic keep that cheap.

- Over `markdown-it` or `marked`: both output an HTML string that needs `dangerouslySetInnerHTML`, and `marked` doesn't sanitize at all.

### 6. Pages

- `layout.tsx`: `<html lang="en">`, the site name linking to `/`, and `metadata` with the title template `%s · Mandrii` (default `Mandrii`).
- `page.tsx` (`/`): `h1` "Posts", one list item per post with the title link, `<time dateTime={publishedAt}>` and the tag names, then the "Older posts" link when `nextCursor` isn't null; "No posts yet." when the list is empty.
- `posts/[slug]/page.tsx`: the title as `h1`, the date and tags, the body, a link back to `/`. `generateMetadata` calls the same `getPublishedPost`, which Next memoizes within one request, so the API is called once; it sets `title`, `openGraph.title`, `openGraph.type: 'article'` and `openGraph.publishedTime`.
- Dates show as `27 December 2026`, formatted with `Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })`, so the server's time zone can't change them.
- `not-found.tsx` and `error.tsx` (a Client Component, as Next requires) show a short message and a link home, and nothing from the error.
- Tags are plain text: tag pages are out of scope.

### 7. Page tests: Playwright, a built app and a fake API

`npm test -w web` runs `vitest run`, then `next build`, then `playwright test`. Playwright's `webServer` starts:

| Process | Port | Serves |
|---|---|---|
| fake API, `posts` scenario | 4010 | two posts per page over two pages, a Markdown post, a 404 slug, a cursor that returns 400, one that returns 500, one that returns `{}` |
| fake API, `empty` scenario | 4011 | no posts |
| `next start`, `API_URL` → 4010 | 3100 | most tests |
| `next start`, `API_URL` → 4011 | 3101 | the empty list |
| `next start`, `API_URL` → port 4019 (nothing listens) | 3102 | the unreachable API |

The fake API is a small Node `http` server in `e2e/fake-api.ts`, run by Node 26's built-in type stripping. Its fixtures are declared `satisfies PostPage` and `satisfies PublicPost` with `import type` from `src/api/gen/`, so a contract change that breaks them fails `typecheck`. It counts requests per path and exposes the counts at `GET /__requests`, which the cache test reads. Every scenario is chosen by URL or by server, never by changing the fake API's state between tests, because the data cache would serve the earlier answer.

- One production build, tested as `next start`. The standalone `server.js` gets its own smoke check (task 6.2) rather than running every test through it, which would need the static-file copy steps of a deploy.
- Locally, `playwright test` can run against `next dev` for faster red/green (`E2E_DEV=1`, documented in `web/README.md`); CI always tests the build.
- Chromium only (`projects: [{ name: 'chromium' }]`), one worker, all servers on `127.0.0.1`.

- Over a real API and database in the page tests: slower, needs seeding through the owner routes, and couples the site's tests to API behaviour that the API's own tests already cover.
- Over Vitest with React Testing Library: can't render the async pages (Next's own guide), and would add `jsdom` and Testing Library for little.

### 8. Lint: one root config

`eslint.config.js` adds `eslint-config-next/core-web-vitals` for `web/**/*.{ts,tsx}`, with `settings.next.rootDir: 'web/'`, and ignores `web/.next/`, `web/src/api/gen/` and `web/next-env.d.ts`. `eslint-config-next` is a root dev dependency, because the root config imports it.

A spike in scratch with this repo's exact config versions showed all three rule families firing on one `web/` file: type-aware typescript-eslint (`require-await`, `no-floating-promises`), SonarJS (`void-use`), Next (`no-img-element`) and accessibility (`jsx-a11y/alt-text`). Without `rootDir`, Next's rule printed "Pages directory cannot be found"; the setting removes that.

- Over a separate `eslint` run inside `web/`: two configs to keep in step and a root script that calls both.

### 9. CI

The `checks` job gains one step after `npm ci`: `npx playwright install --with-deps chromium`. A failed install fails the job (ci spec). `npm test` then runs the web tests with the rest. Next's build and the page tests should take a few minutes, within the job's 10-minute limit; task 7.1 records the real time.

### 10. The API side

The posts spec gains "A post body is Markdown source". The API already stores the body unchanged; task 1.3 pins that with a test, and nothing in the API changes.

## Risks / Trade-offs

- [`@hey-api/openapi-ts` is pre-1.0 and its Next client is less used than `openapi-fetch`] → Pinned exactly, output committed and reviewed, drift checked in `npm test`. If the Next client breaks, the fallback is its types plus a hand-written `fetch` wrapper (§2).
- [ESLint 10 peer warnings from `eslint-config-next`'s plugins] → Accepted; the spike shows they lint correctly. Dependabot will propose the plugin releases that widen the range.
- [Every page renders per request] → The API data is cached for 60 s; rendering a short page is cheap at this traffic. Static generation can come with on-demand revalidation later.
- [A published post can stay unseen until the next request after 60 s, and a failing API can leave a stale cached page] → Stated in the spec; instant invalidation by tag is the follow-up.
- [Page tests make `npm test` and CI slower and need a browser] → One build, one browser, one worker; the time is recorded in task 7.1.
- [Async Server Components have no unit tests] → Their logic lives in `src/api/posts.ts` and small pure helpers, which have Vitest tests; the pages themselves have browser tests.
- [The host check of Node 26 is untested by Next's docs, which use Node 24] → The tests and CI run on Node 26 (`.nvmrc`); the deploy change picks the image.

## Migration Plan

None. A new app, nothing deployed. Rollback is reverting the change.

## Open Questions

- The site name and the home page's `h1` ("Mandrii", "Posts") are placeholders until the design work; changing them later changes no requirement's behaviour.
