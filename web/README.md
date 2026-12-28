# web

The public site at `mandrii.com`: a Next.js 16 app (App Router, React 19). It reads posts only from the API, through the contract in `api/openapi.yaml`. Why Next.js, and why a separate app from the studio: `docs/decisions/ADR-004-nextjs-for-web-and-studio.md`.

Use Node 26 (`.nvmrc`). Run commands from the repo root.

## Run it against the local API

Start the API (see [api/README.md](../api/README.md)), then:

```sh
API_URL=http://127.0.0.1:3000 npm run dev -w web -- --port 3001
```

`API_URL` is the API's address. It's read on the server when a request runs, never at build time, so `next build` needs no API. Without it every page shows the error page.

| Command | What it does |
|---|---|
| `npm run dev -w web` | Development server (http://localhost:3000 unless `--port` is given) |
| `npm run build -w web` | Production build |
| `npm run start -w web` | Serves the production build (needs `API_URL`) |
| `npm run typecheck -w web` | `next typegen` (route types and `next-env.d.ts`), then `tsc -p .` |
| `npm test -w web` | Vitest, then `next build`, then the Playwright page tests |

`typecheck` runs `next typegen` first because the route types and `next-env.d.ts` are generated and not committed, so a clean checkout has none until it runs.

Next.js collects anonymous usage data by default. To turn it off on your machine: `npx next telemetry disable` (CI sets `NEXT_TELEMETRY_DISABLED=1`).

## Tests

- **Unit tests** (Vitest, `src/**/*.test.ts`): the API wrapper (`src/api/posts.ts`), and the date and cursor helpers.
- **Page tests** (Playwright, `e2e/`): the production build in Chromium. `playwright.config.ts` starts a fake API (`e2e/fake-api.ts`, port 4010, answering from `e2e/fixtures.ts`) and three `next start` servers: 3100 (posts), 3101 (no posts) and 3102 (an API that can't be reached). Successful pages are checked with JavaScript turned off, since they must work from the server's HTML.

Install the browser once: `npx playwright install chromium`. To rerun one page test file after a build:

```sh
npm run build -w web
npx -w web playwright test e2e/post.test.ts
```

Each `next start` clears Next's data cache (`.next/cache/fetch-cache`) first, so a rerun never sees an earlier run's API answers. `e2e/refresh.test.ts` waits past the 60-second cache window, so the page tests take a little over a minute.

## The API client

The typed client generated from `api/openapi.yaml` lives in the workspace package `@mandrii/api-client` ([packages/api-client](../packages/api-client/README.md)), shared with the studio. Pages don't call it directly; they use `src/api/posts.ts`, which turns each API answer into "a post or page", "not found" (`null`), or a thrown error.

## Styles

Tailwind CSS v4, built by its Turbopack loader (`next.config.ts`), with Tailwind's default theme. `src/app/globals.css` imports only Tailwind's theme and utilities, not its reset (Preflight): the site has no design yet, and post bodies rely on the browser's own styles for headings, lists and links. Turning the reset on, and styling post bodies (`@tailwindcss/typography` or our own prose styles), belongs to the site's design change. `@source inline('sr-only')` generates the class remark-gfm writes on the footnotes heading, because Tailwind never scans `node_modules`.

`e2e/styles.test.ts` fails if the reset sneaks in (body headings, bullets and link underlines) or the post list's styles are lost.

## Behaviour worth knowing

- API results are cached for 60 seconds per server, then refreshed in the background, so a published or unpublished post can take a little longer than that to show its new state.
- The site caches what each API answer means, not the HTTP response (`unstable_cache` in `src/api/posts.ts`): a post, a page of posts, or "not found". So an unpublished post turns into a 404 after the window, like an edit shows. A 5xx, a timeout (8 s) or a network error isn't cached: the previous result goes on being served. (Next's fetch cache stores only 200 responses, which would keep an unpublished post up for good.) Slugs that don't match the contract's pattern (lower-case letters, digits, single hyphens, at most 100 characters), and cursors over 400 characters, get the 404 page without calling the API.
- Known limits of the cache, accepted for one small instance: a cached result has no maximum age, so during a long API outage (or after a restart, since the cache is on disk) the old content goes on being served; while the API fails, every request past the window tries a refresh (up to 8 s each) and logs the error; and each well-formed slug the API answers 404 for, and each cursor it rejects, keeps one small "not found" entry, which nothing evicts. Cursors are opaque to the site, so they aren't checked beyond their length.
- The 404 and error pages have the right status code in the first response, but their text appears only after the page's JavaScript runs (Next sends it in the React payload).
