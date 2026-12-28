# Proposal

## Why

The API can list every post with filters and sorting (`GET /studio/posts`, merged in add-studio-list-api), but the owner has no screen to see them: managing posts still means `curl`. ADR-004 picks a second Next.js app, `studio/`, for the owner's tool. Its first page is the post list, which every later studio page (editor, publishing, tags) starts from.

## What Changes

- New npm workspace `studio/` (`@mandrii/studio`): a Next.js 16 app (React 19, App Router, TypeScript), the same framework and versions as `web/`. Its `dev` and `start` commands listen on `127.0.0.1:3002` only, because the API's studio routes are unauthenticated; Next listens on every address by default. It also answers only requests whose `Host` is `127.0.0.1` or `localhost` (421 otherwise), so a web page in the owner's browser can't reach it through DNS rebinding.
- `/` lists posts of every status, 20 per page, last updated first. Each post shows its title (a link to `/posts/{id}`), its status in words, its tag names and the date it is sorted by, with London time.
- A plain GET form filters by status and sorts by last updated, created or published date, newest or oldest first. Each tag in the list links to the list filtered by that tag; the active tag shows with a link that removes it. Changing a filter starts again from the first page.
- "Next page" follows the API's `nextCursor` and keeps the filters; later pages also have a "First page" link.
- A link with a value the API wouldn't accept shows a short message and a link to all posts, without calling the API. A page link the API rejects (a cursor from another query) shows a message and a link to the first page with the same filters. An empty list says whether there are no posts at all, none match the filters, or no more follow.
- Every load reads the API fresh: the studio caches nothing.
- An unknown address (including `/posts/{id}` until the editor change builds it) gets the studio's 404 page. An API failure or a missing `API_URL` gets an error page with status 500 and no technical detail.
- The layout works at phone and laptop widths and uses no UI library. The list, its form, tag links, paging and messages work without JavaScript; the 404 and error pages show their text once JavaScript runs, as in `web/` (ADR-004). No phone can reach the studio until it is deployed with login; the phone width prepares for that.
- The generated API client moves from `web/src/api/gen/` to a new workspace package, `packages/api-client` (`@mandrii/api-client`), with its generator config and drift test. `web/` imports it from there and behaves the same. No build step: Next compiles a workspace package's TypeScript itself.
- `npm run lint` covers `studio/` with the same Next and accessibility rules as `web/`. `studio/` has its own Vitest tests and Playwright page tests against a fake API. CI runs them without a workflow change.
- `studio/PRODUCT.md` records the studio's product facts for design work (Impeccable).
- No new dependency: `studio/` and `packages/api-client` declare packages the repo already uses, at the same versions.

## Capabilities

### New Capabilities
- `studio-site`: what the owner sees in the studio app: where it listens, the post list with its paging, filters and sorting, its messages for bad links and empty lists, and its 404 and error pages.

### Modified Capabilities
- `ci`: the page-test scenario covers Playwright page tests in any workspace, not only `web/`.

## Out of scope

- Owner login and any deploy of the studio. It stays on 127.0.0.1.
- The post page, editor, create, publish, unpublish, tag editing and delete. `/posts/{id}` is linked but shows the 404 page until the editor change.
- A tag dropdown listing every tag: no API route lists tags carried only by drafts (`GET /tags` lists published ones). Backlog: `GET /studio/tags`.
- Title search, post counts per status, a page-size control.
- A headless UI library (Radix UI, React Aria, Base UI). Compared in design.md; revisited with the editor.
- A shared UI package. The two apps share no components yet.
- Instant refresh of `web/` when a post changes.
- Brand or visual design beyond plain, readable CSS Modules.
- Statistics.

## Impact

- New workspaces `studio/` (pages, CSS Modules, the API wrapper, helpers, fake API and page tests) and `packages/api-client` (the generated client, its config and drift test). Root `package.json` workspaces and the lockfile.
- `web/`: imports the client from `@mandrii/api-client`; `openapi-ts.config.ts`, `src/api/gen/`, `src/api/gen.test.ts`, the `api-client` script and the `@hey-api/openapi-ts` dev dependency move out. No behaviour change.
- `eslint.config.js`: Next's rules also for `studio/**`; ignores for the studio's build output and the client's new path.
- `.gitignore`: the studio's `next-env.d.ts` and Playwright output.
- `.github/dependabot.yml`: the comment naming the generated client's path.
- Docs: root `README.md`, `web/README.md` (the client section), new `studio/README.md` and `packages/api-client/README.md`, `docs/backlog.md` (`GET /studio/tags`, and the same `Host` check for the API, which has the DNS-rebinding exposure today).
- Specs: new `studio-site`; `ci` modified.
- No API change, no migration, no CI workflow change.
