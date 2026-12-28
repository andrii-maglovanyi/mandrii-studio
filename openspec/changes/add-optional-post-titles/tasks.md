# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module or export) before the code changes; for a new module, first add a stub that returns a wrong value. Each task ends with a mutation check (break the new code, watch the test go red) and with `npm test`, `npm run lint` and `npm run typecheck` passing before its commit. Tests need Docker running (`docker compose up -d --wait`).

Every task that changes a route or schema also regenerates the contract and the client, because `npm test` checks both: `npm run openapi -w api`, `npm run openapi:validate -w api` and `npm run api-client -w @mandrii/api-client`. When a new required response field makes typed test data in `web/` or `studio/` stop compiling, add the field to that data in the same task (test data only, no app behaviour).

The order keeps every commit green: `web/` switches to `displayTitle` (4.2) before the public `title` can be null (4.3), because Next's `openGraph.title` doesn't accept `null`.

## 1. Database

- [ ] 1.1 Add migration `api/src/db/migrations/0005-make-post-title-optional.ts` (`ALTER TABLE posts ALTER COLUMN title DROP NOT NULL`, design.md §7) and make `title` `string | null` in `api/src/db/types.ts`. Start with a failing test in `api/src/db/schema.test.ts`: a post inserted directly with a NULL title is stored ("Untitled post stored"). Add a guard test that an empty title `''` is still rejected, next to the existing blank-title one, and prove it can fail by dropping the `\S` part of the check in a scratch copy of the constraint. Verify: `npm test -w api -- src/db` passes, and `npm run migrate` applies 0005 to the dev database.

## 2. The display title function

- [ ] 2.1 Add `api/src/posts/display-title.ts` with one pure function taking `title`, `body`, `publishedAt` and `createdAt` (design.md §5 and §6), and `display-title.test.ts` beside it, with no database. Start from a stub returning `''` and a failing test: a post titled "Hello world" gives "Hello world". Then add a test per spec scenario of "A display title made from the body" (plain-text cases), "A display title is short" and "A display title made from the date", plus:
  - an emoji or a combining accent at character 60 is not split (graphemes)
  - a trailing comma or dash before the cut is removed before `…`
  - the 2 000-character window counts code points: a body of 1 999 astral characters (for example `𝔸`) and then a sentence keeps the window at 2 000 code points
  - whitespace-only body gives the date

  Treat the body as plain text in this task (2.2 adds Markdown). Verify: `npm test -w api -- src/posts/display-title.test.ts` passes. Mutation checks: counting UTF-16 units instead of graphemes breaks the emoji test; cutting at the last space before character 60 instead of 61 breaks "Last word ends at the limit".
- [ ] 2.2 Read the body as Markdown (design.md §4). Add `mdast-util-from-markdown` 2.1.0, `mdast-util-gfm` 3.1.0 and `micromark-extension-gfm` 3.0.0 to `api/package.json` (exact versions, approved with this plan). Start with a failing test: "**Big** news: [the site](https://mandrii.com) is ~~down~~ `up` &amp; running." gives "Big news: the site is down up & running". Then add a test per scenario of "Markdown in a display title is plain text", plus:
  - a list item first ("- Bought bread. Then milk." gives "Bought bread")
  - an image with alt text gives the alt text, one without alt gives nothing (and the date when nothing else follows)
  - a table first, then a paragraph: the paragraph
  - a footnote reference (`Hello[^1].`) gives "Hello"
  - an unclosed code fence of 2 500 characters gives the date ("Text only after the first 2 000 characters")

  Verify: tests pass; `npm ls mdast-util-from-markdown mdast-util-gfm micromark-extension-gfm` shows one copy of each, deduped with `web/`'s; `git diff package-lock.json` adds no new package entry; `npm audit` reports nothing new. Mutation check: keeping `html` node values breaks "Inline HTML".

## 3. Owner routes

- [ ] 3.1 Accept untitled posts on the owner routes. Start with a failing test in `api/src/posts/posts.test.ts`: `POST /studio/posts` with a valid `slug` and `body` and no `title` responds 201 with `title` null. Then add tests:
  - `title` null on create: 201 with `title` null, and `GET /studio/posts/{id}` returns `title` null
  - `PATCH` with `title` null removes a title; `PATCH` with `title` "Hello" adds one; `PATCH` with only `body` keeps `title` null
  - `title` `""` and `"   "`: 400 naming `title` with the readable "visible character" message; `title` 42: 400 with exactly one `errors` entry for `title`
  - `slug` null and `body` null on `PATCH`: 400, post unchanged

  Rewrite the tests whose behaviour the spec changes: the "required field missing" test and the api-errors "Several missing fields" test (now `slug` and `body` only). Write the request `title` as one schema with `type: ['string', 'null']` and the owner response `title` as nullable (design.md §2); the public responses keep `title` a string until 4.3. Make the store types and `postgres-store.ts` carry `string | null`. Contract, red first in `api/src/openapi/contract.test.ts`: `Post.title`, `NewPost.title` and `PostChanges.title` allow null, and `NewPost` no longer lists `title` as required. Update the post fields line in `api/README.md`. Verify: tests pass. Mutation check: putting `title` back in `required` breaks the first test.
- [ ] 3.2 Add `displayTitle` to the owner post and the studio list item. Start with a failing test in `posts.test.ts`: an untitled post with body "Went to the sea today. The water was cold." has `displayTitle` "Went to the sea today" from `GET /studio/posts/{id}`. Then add tests:
  - a titled post: `displayTitle` equals `title` on create, read, change and list
  - an untitled post with a 5 000-character body: its list item has the same `displayTitle` as `GET /studio/posts/{id}` ("Untitled post in the list")
  - `PATCH` of the body changes `displayTitle` ("Body changed")
  - `displayTitle` sent in `POST` or `PATCH`: 400, nothing created or changed
  - an untitled draft with an empty body and `created_at` set in SQL to `2026-12-27T23:30:00Z`: `displayTitle` "27 December 2026"

  The list query selects `CASE WHEN title IS NULL THEN left(body, 2000) END` instead of the body (design.md §5); the single-post routes pass the full body. Update the "exactly these fields" tests the spec changes ("Post fields", "List item fields"), and the contract test for the `Post` and `StudioPostSummary` properties. Update `api/README.md`. Verify: tests pass. Mutation check: returning `title ?? ''` from the list breaks the list test.

## 4. Public routes and the site

- [ ] 4.1 Add `displayTitle` to `GET /posts`, `GET /posts/{slug}` and `GET /tags/{slug}/posts`. Start with a failing test in `api/src/posts/public-posts.test.ts`: a published untitled post whose body starts "Went to the sea today." has `displayTitle` "Went to the sea today" in `GET /posts`. Then add tests:
  - `GET /posts/{slug}` of an untitled post with an empty body published at `2026-12-27T23:30:00Z` (set in SQL): `displayTitle` "27 December 2026", the same as its list item
  - in `api/src/posts/tag-browsing.test.ts`: the untitled post's item in `GET /tags/go/posts` has the same `displayTitle`
  - a titled published post: `displayTitle` equals `title` on all three routes

  The public list queries select the same `CASE … left(body, 2000)` as 3.2. Update the "exactly these fields" tests in both files and the contract test for `PostSummary` and `PublicPost`. Update the `GET /posts` and `GET /posts/{slug}` rows in `api/README.md`. Verify: tests pass.
- [ ] 4.2 The site shows `displayTitle`. Start with a failing Playwright test in `web/e2e/post.test.ts`: the fake API returns a post with `displayTitle` "Went to the sea today" (and, in this task, a different `title`, so the test can only pass on `displayTitle`), and the page's `h1` is "Went to the sea today" with the whole body below it. Then add tests:
  - `web/e2e/home.test.ts`: the list link shows `displayTitle`
  - `web/e2e/metadata.test.ts`: `<title>27 December 2026 · Mandrii</title>` and `og:title` "27 December 2026" for a post with that `displayTitle`

  Change `web/src/app/page.tsx` and `web/src/app/posts/[slug]/page.tsx`. Verify: `npm test -w @mandrii/web` passes, and `grep -rn "\.title" web/src` finds no post title read.
- [ ] 4.3 Let the public `title` be null. Start with a failing test in `public-posts.test.ts`: the untitled post's item in `GET /posts` and `GET /posts/{slug}` has `title` null (record in the commit what the serializer sent before: `""` or a 500). Add the same check to `tag-browsing.test.ts`. Make `title` nullable in the public response schemas; contract test red first: `PostSummary.title` and `PublicPost.title` allow null. Change the fake API fixtures in `web/e2e/` to send `title: null` for untitled posts. Verify: tests pass, and `web/` type-checks with the regenerated client.

## 5. The studio list

- [ ] 5.1 The studio list shows `displayTitle`, muted when made up (design.md §8). Start with a failing Playwright test in `studio/e2e/list.test.ts`: the fake API lists a post with `title` null and `displayTitle` "Went to the sea today" and a post titled "Hello"; the first link reads "Went to the sea today" and has the accessible name "Untitled: Went to the sea today". Then add tests:
  - the untitled link's computed colour equals that of a `text-muted-foreground` element, and "Hello"'s doesn't; "Hello"'s accessible name is "Hello"
  - at 375 CSS pixels a long untitled display title wraps without sideways scrolling (extend the data of the phone-width test in `studio/e2e/layout.test.ts`)

  Change `studio/src/app/post-row.tsx`, with the visually hidden prefix as Tailwind's `sr-only`. Verify: `npm test -w @mandrii/studio` passes. Mutation check: removing the prefix breaks the accessible-name test.

## 6. Backlog and integration check

- [ ] 6.1 Update `docs/backlog.md`: remove roadmap sub-item 1 and renumber the others; add "With the studio editor: for a post without a title, suggest a slug from its date" (design.md §9). Then run from the repo root: `npm ci`, `npm audit`, `npm test`, `npm run lint`, `npm run typecheck` and `openspec validate add-optional-post-titles --strict`. With `npm run dev`, create an untitled post with `curl` (README example), publish it, and check `displayTitle` on `GET /studio/posts`, `GET /posts` and the post page on the site, and the muted row in the studio. Run the Impeccable detector on the changed pages (the site's post page and home page, the studio list). Verify: all commands pass; their output goes in the commit message or the PR.

## Workflow follow-up

- Request a code review (`requesting-code-review`) covering the specs too, and fix its findings test first.
- Archive the change (`openspec-archive-change`) so the spec updates merge with the code.
- Open the PR and finish the branch (`finishing-a-development-branch`).
- Next change: roadmap item 2, search and status counts for the studio list.
