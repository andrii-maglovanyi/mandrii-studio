# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module or export) before the code changes. Each task ends with a mutation check (break the new code, watch the test go red) and with `npm test`, `npm run lint` and `npm run typecheck` passing before its commit. Tests need Docker running (`docker compose up -d --wait`).

Every task that changes a route or schema also regenerates the contract and the client, because `npm test` checks both: `npm run openapi -w api`, `npm run openapi:validate -w api` and `npm run api-client -w @mandrii/api-client`.

The order keeps every commit type-checking: `title` becomes `string | null` in the database types only together with the store (2.1), and the public `title` becomes nullable in the same task as the site's post page (3.1), because Next's `openGraph.title` doesn't accept `null`.

## 1. Database

- [x] 1.1 Add migration `api/src/db/migrations/0005-make-post-title-optional.ts` (`ALTER TABLE posts ALTER COLUMN title DROP NOT NULL`, design.md §6). Leave `title` a `string` in `api/src/db/types.ts` until 2.1. Start with a failing test in `api/src/db/schema.test.ts`: a post inserted directly with a NULL title is stored ("Untitled post stored"). Add a guard test that an empty title `''` is still rejected naming `posts_title_format`, next to the existing blank-title one, and prove it can fail by dropping the `\S` part of that check in a scratch database. If Kysely's insert types refuse a NULL `title` before 2.1, write that insert with `sql`. Verify: `npm test -w api -- src/db` passes, and `npm run migrate` applies 0005 to the dev database.

## 2. Owner routes

- [x] 2.1 Accept untitled posts on the owner routes. Start with a failing test in `api/src/posts/posts.test.ts`: `POST /studio/posts` with a valid `slug` and `body` and no `title` responds 201 with `title` null. Then add tests:
  - `title` null on create: 201 with `title` null, and `GET /studio/posts/{id}` and `GET /studio/posts` return `title` null
  - `PATCH` with `title` "Hello" on an untitled post adds a title; `PATCH` with only `body` keeps `title` null
  - an untitled post keeps `title` null in the responses of `PUT /studio/posts/{id}/publication` and `PUT /studio/posts/{id}/tags`, and after `DELETE /studio/posts/{id}/publication` (204) (in `publication.test.ts` and `post-tags.test.ts`)
  - `title` `""` and `"   "`: 400 naming `title` with the readable "visible character" message; `title` 42: 400 with exactly one `errors` entry for `title`
  - `slug` null and `body` null on `PATCH`: 400, post unchanged

  Rewrite the tests whose behaviour the spec changes: `{ title: null }` in "returns 400 for invalid value %j" becomes a test that `PATCH` with `title` null removes the title ("Title removed"); "lists each missing field for an empty object" now expects `slug` and `body` only. Make `title` `string | null` in `api/src/db/types.ts`, the store types and the owner mappings in `postgres-store.ts`. Write the request `title` as one schema with `type: ['string', 'null']` and the owner response `title` as nullable (design.md §2); the public responses keep `title` a string until 3.1. Contract, red first in `api/src/openapi/contract.test.ts`: `Post.title`, `StudioPostSummary.title`, `NewPost.title` and `PostChanges.title` allow null, and `NewPost` no longer lists `title` as required. Update the post fields line and the `curl` example notes in `api/README.md`. Verify: tests pass, and `studio/` type-checks with the regenerated client. Mutation check: putting `title` back in `required` breaks the first test.

## 3. Public routes and the site

- [x] 3.1 Let the public `title` be null, and name an untitled post by its date on the post page. API first, in `api/src/posts/public-posts.test.ts`: a failing test that an untitled published post has `title` null in `GET /posts` and `GET /posts/{slug}` (record in the commit what the serializer sent before: `""` or a 500), and the same in `tag-browsing.test.ts` for `GET /tags/{slug}/posts`. Make `title` nullable in the public response schemas and mappings; contract test red first: `PostSummary.title` and `PublicPost.title` allow null. Then the site, with failing Playwright tests against the fake API for a post with `title` null published at `2026-12-27T23:30:00.000Z`, tag "Sea", body "Went to the sea today.":
  - `web/e2e/post.test.ts`: the `h1` is "27 December 2026" inside a `<time>` with that `dateTime`, the tag and body show below it, and the date appears once on the page
  - `web/e2e/metadata.test.ts`: `<title>27 December 2026 · Mandrii</title>` and `og:title` "27 December 2026"; and "London day in the name" with `2026-06-30T23:30:00.000Z` gives "1 July 2026"
  - the no-JavaScript test gets the untitled case ("Untitled post without JavaScript")

  Change `web/src/app/posts/[slug]/page.tsx` (heading, metadata) using `formatDate`. Verify: `npm test` passes in `api/` and `web/`. Mutation check: rendering the date line under an untitled heading breaks the "appears once" test.
- [x] 3.2 The home list names an untitled post by its date. Start with a failing Playwright test in `web/e2e/home.test.ts`: the fake API lists a post with `title` null published at `2026-12-27T23:30:00.000Z` with the tag "Sea"; its link to `/posts/{slug}` reads "27 December 2026", "Sea" follows, and the date isn't shown a second time in that item. Change `web/src/app/page.tsx`. Verify: `npm test -w @mandrii/web` passes, and a titled post in the same list still shows its title and date line. Mutation check: keeping the date line for untitled posts breaks the test.

## 4. The studio list

- [x] 4.1 Untitled posts stand out in the studio list (design.md §4 and §5). Start with a failing Playwright test in `studio/e2e/list.test.ts`: the fake API lists a draft with `title` null, `publishedAt` null, `createdAt` `2026-12-27T23:30:00.000Z` and slug `sea-walk`, and a post titled "Hello"; the draft's link reads "27 December 2026", has the accessible name "Untitled: 27 December 2026", and is followed by `sea-walk`. Then add tests:
  - the untitled link's computed `font-style` is `italic` and its colour equals that of a `text-muted-foreground` element; "Hello" is upright, not that colour, its accessible name is "Hello", and its row shows no slug
  - an untitled post with `createdAt` 1 January 2027 and `publishedAt` 5 January 2027 reads "5 January 2027"
  - at 375 CSS pixels an untitled post with a 100-character slug doesn't make the page scroll sideways (extend the data of the phone-width test in `studio/e2e/layout.test.ts`)

  Add a long London date format to `studio/src/format/date.ts` with a unit test in `date.test.ts` (winter and summer cases, red first), and change `studio/src/app/post-row.tsx`. Verify: `npm test -w @mandrii/studio` passes. Mutation checks: removing the `sr-only` prefix breaks the accessible-name test; removing `italic` breaks the style test; using `createdAt` always breaks the published case.

## 5. Backlog and integration check

- [x] 5.1 Update `docs/backlog.md`: remove the "Optional post titles" sub-item from the studio roadmap and renumber the rest; add "With the studio editor: for a post without a title, suggest a slug from its date" (design.md §7). Then run from the repo root: `npm ci`, `npm audit`, `npm test`, `npm run lint`, `npm run typecheck` and `openspec validate add-optional-post-titles --strict`. With `npm run dev`, create an untitled post with `curl`, publish it, and check `title` null on `GET /studio/posts` and `GET /posts`, the dated heading on the site's post and home pages, and the italic muted row with its slug in the studio. Run the Impeccable detector on the changed pages (the site's post page and home page, the studio list). Verify: all commands pass; their output goes in the commit message or the PR.

## Workflow follow-up

- Request a code review (`requesting-code-review`) covering the specs too, and fix its findings test first.
- Archive the change (`openspec-archive-change`) so the spec updates merge with the code.
- Open the PR and finish the branch (`finishing-a-development-branch`).
- Next change: the studio roadmap's search and status counts for the post list.
