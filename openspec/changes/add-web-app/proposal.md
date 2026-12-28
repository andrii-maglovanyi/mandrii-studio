# Proposal

## Why

The API can serve published posts (`GET /posts`, `GET /posts/{slug}`), but nothing shows them: there is no website yet. The blog comes before the contact page and the meetups feature, and the studio editor comes after it, so the first step is the public site at `mandrii.com` reading the public routes through the contract in `api/openapi.yaml`. ADR-004 picks Next.js for it and, later, for the studio.

## What Changes

- New npm workspace `web/`: a Next.js 16 app (React 19, App Router, TypeScript), run with `next start`. No standalone output, Dockerfile or deploy yet.
- `/` lists published posts, newest first, 20 per page, each with its title (linking to the post), publication date (the London calendar day) and tags. An "Older posts" link follows the API's `nextCursor` (`/?cursor=...`). Other query parameters, such as tracking parameters added by sharing sites, are ignored.
- `/posts/{slug}` shows one published post: title, date, tags and the body rendered as Markdown (CommonMark plus GFM). Raw HTML and images in a body are not rendered; unsafe links show as plain text. Each post page has its own `<title>` and Open Graph tags for link previews.
- An unknown post, a draft, a malformed or overlong slug, a cursor the API rejects, and an empty or repeated cursor get a 404 page. An API failure gets an error page with status 500 and no technical detail. The status is right in the first response; the two pages' text shows once their JavaScript runs.
- Pages send `X-Content-Type-Options` and `Referrer-Policy`, and no `X-Powered-By`. Title and preview tags are always in `<head>`, for every crawler (`htmlLimitedBots`).
- API responses are cached by Next.js for 60 seconds per server, then refreshed in the background (stale-while-revalidate). Instant refresh on publish waits for the studio.
- A typed client generated from `api/openapi.yaml` with `@hey-api/openapi-ts` (its Next.js client, so Next's cache options reach `fetch`). `npm test` fails when the generated code is out of date.
- Page tests in a real browser with Playwright (Chromium) against the production build and a small fake API whose fixtures are typed by the generated contract types.
- `npm run lint` covers `web/` with Next's rules (including accessibility) on top of the existing ones. CI installs Chromium for the page tests and turns off Next's telemetry.
- The posts capability states that a post body is Markdown source, stored and returned unchanged.
- ADR-004 (Next.js for the public site and the studio, as two apps), Proposed until this change merges.
- New dependencies, approved by the owner:
  - runtime in `web/`: `next` 16.5.3, `react` and `react-dom` 19.3.1, `react-markdown` 10.1.0, `remark-gfm` 4.0.1
  - dev: `@types/react`, `@types/react-dom`, `eslint-config-next` 16.5.3, `@hey-api/openapi-ts` 0.99.0 (exact), `@playwright/test` 1.66.1 (exact)
  - also declared in `web/` at the versions the repo already uses (no new package): `vitest` ^5.1.2, `@types/node` ^26.6.12
  - transitive, not used by this change: `next` brings optional native packages (`sharp` and its `@img/*` binaries for image optimisation, the `@next/swc-*` compilers) and `@next/safe-image-optimization` with about 12 native sub-packages; Playwright brings `playwright` and `playwright-core`. None runs an install script.
- Root `overrides`, scoped to the generator's own packages, raise three of its pinned transitive dependencies to patched releases in the same major version: `cross-spawn` 7.1.2 and `semver` 7.8.6 under `@hey-api/shared`, `js-yaml` 4.3.3 under `@hey-api/json-schema-ref-parser`. Without them `npm audit` reports 2 critical, 3 high and 1 moderate advisory, and the dependency review check fails. 0.99.0 is the latest release. Checked in scratch: with the overrides, `npm audit` finds 0 vulnerabilities and the generator still runs.

## Capabilities

### New Capabilities
- `public-site`: what visitors see at `mandrii.com`: the post list and its paging, a post page with its Markdown body and link-preview tags, the 404 and error pages, response headers, and how fresh the pages are.

### Modified Capabilities
- `posts`: a post body is Markdown source (CommonMark plus GFM), stored and returned exactly as sent.
- `ci`: the CI check installs Chromium so the page tests in `npm test` run; "New workspace added" holds for workspaces that need nothing more than CI provides.

## Out of scope

- The studio (`studio/`), login, the editor, post stats and cross-posting.
- The contact page, tag pages (`/tags/{slug}`) and a tag list. Tags show as plain text for now.
- Excerpts in the list. The list shows only what the API returns; an excerpt would be a new API field.
- A "newer posts" link: the API has no previous-page cursor.
- Instant revalidation when a post is published (`revalidateTag` from a route the API calls).
- Next.js "Cache Components" mode.
- Runtime validation of API responses.
- Design and branding beyond plain, readable CSS Modules; images in posts and `next/image`.
- A Content-Security-Policy (needs per-request nonces in Next; backlog).
- Standalone output, Dockerfile, reverse proxy, deploy and production environment variables.
- Bilingual posts, canonical URLs per language, RSS, a sitemap.
- A shared `packages/` workspace. The generated client lives in `web/` until `studio/` needs it.
- Vitest component tests with React Testing Library.

## Impact

- New workspace `web/` (app routes, the generated client in `web/src/api/gen/`, CSS Modules, the fake API and Playwright tests); root `package.json` workspaces, `overrides` and lockfile.
- `eslint.config.js`: Next's rules scoped to `web/**`; ignores for `.next/`, generated code and `next-env.d.ts`.
- `.github/workflows/ci.yml`: a step that installs Chromium before `npm test`; `NEXT_TELEMETRY_DISABLED=1`.
- `.github/dependabot.yml`: the exact-pinned generator gets its own update PRs, outside the minor/patch group.
- `.gitignore`: Playwright output and `web/next-env.d.ts`.
- Docs: root `README.md` (the new workspace), a `web/README.md` (run, test, regenerate the client), `docs/decisions/ADR-004-nextjs-for-web-and-studio.md`, `docs/backlog.md` (follow-ups this change defers).
- Specs: new `public-site`; `posts` and `ci` modified.
- No API change, no migration.
