# Proposal

## Why

The API can serve published posts (`GET /posts`, `GET /posts/{slug}`), but nothing shows them: there is no website yet. The blog comes before the contact page and the meetups feature, and the studio editor comes after it, so the first step is the public site at `mandrii.com` reading the public routes through the contract in `api/openapi.yaml`. ADR-004 picks Next.js for it and, later, for the studio.

## What Changes

- New npm workspace `web/`: a Next.js 16 app (React 19, App Router, TypeScript) that self-hosts as a standalone Node server. No Dockerfile or deploy yet.
- `/` lists published posts, newest first, 20 per page, each with its title (linking to the post), publication date and tags. An "Older posts" link follows the API's `nextCursor` (`/?cursor=...`).
- `/posts/{slug}` shows one published post: title, date, tags and the body rendered as Markdown (CommonMark plus GFM). Raw HTML in a body is not rendered. Each post page has its own `<title>` and Open Graph tags for link previews.
- An unknown post, a draft, a malformed slug or a cursor the API rejects gets a 404 page. An API failure gets an error page with status 500, never a blank or half-rendered page.
- API responses are cached by Next.js and become eligible for background revalidation 60 seconds after they were fetched. Instant refresh on publish waits for the studio.
- A typed client generated from `api/openapi.yaml` with `@hey-api/openapi-ts` (its Next.js client, so Next's cache options reach `fetch`). `npm test` fails when the generated code is out of date.
- Page tests in a real browser with Playwright (Chromium) against the production build and a small fake API whose fixtures are typed by the generated contract types.
- `npm run lint` covers `web/` with Next's rules (including accessibility) on top of the existing ones. CI installs Chromium for the page tests.
- The posts capability states that a post body is Markdown source, stored and returned unchanged.
- ADR-004 (Next.js for the public site and the studio, as two apps), Proposed until this change merges.
- New dependencies, approved by the owner:
  - runtime in `web/`: `next` 16.5.3, `react` and `react-dom` 19.3.1, `react-markdown` 10.1.0, `remark-gfm` 4.0.1
  - dev: `@types/react`, `@types/react-dom`, `eslint-config-next` 16.5.3, `@hey-api/openapi-ts` 0.99.0 (exact), `@playwright/test` 1.66

## Capabilities

### New Capabilities
- `public-site`: what visitors see at `mandrii.com`: the post list and its paging, a post page with its Markdown body and link-preview tags, the 404 and error pages, and how fresh the pages are.

### Modified Capabilities
- `posts`: a post body is Markdown source (CommonMark plus GFM), stored and returned exactly as sent.
- `ci`: the CI check installs Chromium so the page tests in `npm test` run.

## Out of scope

- The studio (`studio/`), login, the editor, post stats and cross-posting.
- The contact page, tag pages (`/tags/{slug}`) and a tag list. Tags show as plain text for now.
- Excerpts in the list. The list shows only what the API returns; an excerpt would be a new API field.
- A "newer posts" link: the API has no previous-page cursor.
- Instant revalidation when a post is published (`revalidateTag` from a route the API calls).
- Next.js "Cache Components" mode.
- Design and branding beyond plain, readable CSS Modules; images and `next/image`.
- Dockerfile, reverse proxy, deploy and production environment variables.
- Bilingual posts, canonical URLs per language, RSS, a sitemap.
- A shared `packages/` workspace. The generated client lives in `web/` until `studio/` needs it.
- Vitest component tests with React Testing Library.

## Impact

- New workspace `web/` (app routes, the generated client in `web/src/api/gen/`, CSS Modules, the fake API and Playwright tests); root `package.json` workspaces and lockfile.
- `eslint.config.js`: Next's rules scoped to `web/**`; ignores for `.next/` and generated code.
- `.github/workflows/ci.yml`: a step that installs Chromium before `npm test`.
- `.gitignore`: Playwright output.
- Docs: root `README.md` (the new workspace), a `web/README.md` (run, test, regenerate the client), `docs/decisions/ADR-004-nextjs-for-web-and-studio.md`, `docs/backlog.md` (follow-ups this change defers).
- Specs: new `public-site`; `posts` and `ci` modified.
- No API change, no migration.
