# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module or export) before the code changes; for a new module, first add a stub that returns a wrong value. Each task ends with a mutation check (break the new code, watch the test go red) and with `npm test`, `npm run lint` and `npm run typecheck` passing before its commit. Tests need Docker running (`docker compose up -d --wait`).

Every task that changes a route or schema also regenerates the contract and the client, because `npm test` checks both: `npm run openapi -w api`, `npm run openapi:validate -w api` and `npm run api-client -w @mandrii/api-client`. When a new required response field makes typed test data in `web/` or `studio/` stop compiling, add the field to that data in the same task (test data only, no app behaviour).

The order keeps every commit type-checking: `title` becomes `string | null` in the database types only together with the store (3.1), and `web/` switches to `displayTitle` (4.2) before the public `title` can be null (4.3), because Next's `openGraph.title` doesn't accept `null`.

## 1. Database

- [ ] 1.1 Add migration `api/src/db/migrations/0005-make-post-title-optional.ts` (design.md §7): `title` loses `NOT NULL`, and the new column `title_from_body` comes with the check `posts_title_from_body_matches`. Add `title_from_body: string | null` to `api/src/db/types.ts`; leave `title` a `string` there until 3.1. Start with a failing test in `api/src/db/schema.test.ts`: a post inserted directly with a NULL title and `title_from_body` `''` is stored ("Untitled post stored"). Then add tests: a NULL title without `title_from_body`, and a title with `title_from_body`, are rejected naming `posts_title_from_body_matches`; an empty title `''` is still rejected naming `posts_title_format` (a guard: prove it can fail by dropping the `\S` part of that check in a scratch database). If Kysely's insert types refuse a NULL `title` before 3.1, write those inserts with `sql`. Verify: `npm test -w api -- src/db` passes, and `npm run migrate` applies 0005 to the dev database.

## 2. The display title function

- [ ] 2.1 Add `api/src/posts/display-title.ts` (design.md §5 and §6): `titleFromBody(body)` returns the stored text (`''` when the body gives none), and `displayTitle({ title, titleFromBody, publishedAt, createdAt })` returns the title, that text, or the London date. Unit tests in `display-title.test.ts`, no database. Start from stubs returning `'x'` and a failing test: a post titled "Hello world" gives "Hello world". Then add a test per spec scenario of "A display title made from the body" (plain-text cases), "A display title is short" and "A display title made from the date", plus:
  - every result is at most 60 graphemes, `…` included
  - an emoji of several code points (such as a family emoji) straddling the cut is kept whole or left out
  - a trailing comma or dash before the cut is removed before `…`
  - a whitespace-only body and the body `.` give the date

  Treat the body as plain text in this task; 2.2 adds Markdown. Verify: `npm test -w api -- src/posts/display-title.test.ts` passes. Mutation checks: counting UTF-16 units instead of graphemes breaks the emoji test; allowing 60 graphemes before `…` breaks the 60-in-all tests.
- [ ] 2.2 Read the body as Markdown (design.md §4). Add `mdast-util-from-markdown` 2.1.0, `mdast-util-gfm` 3.1.0 and `micromark-extension-gfm` 3.0.0 to `api/package.json` (exact versions, approved with this plan). Start with a failing test: "**Big** news: [the site](https://mandrii.com) is ~~down~~ `up` &amp; running." gives "Big news: the site is down up & running". Then add a test per scenario of "Markdown in a display title is plain text" and "Footnotes in a display title", plus:
  - a list item first ("- Bought bread. Then milk." gives "Bought bread")
  - an image with alt text gives the alt text; one without alt gives nothing, so the date when nothing follows
  - a table first, then a paragraph: the paragraph
  - "Text only after the first 2 000 code points" (an unclosed code fence of 2 500 characters)
  - "Window counted in code points": a closed code block of 1 500 `𝔸` (3 000 UTF-16 units), then "Hello." gives "Hello"

  Verify: tests pass; `npm ls mdast-util-from-markdown mdast-util-gfm micromark-extension-gfm` shows one copy of each, deduped with `web/`'s; `git diff package-lock.json` adds no new package entry; `npm audit` reports nothing new. Mutation checks: keeping `html` node values breaks "Inline HTML"; cutting the window with `body.slice(0, 2000)` breaks "Window counted in code points".

## 3. Owner routes

- [ ] 3.1 Accept untitled posts on the owner routes. Start with a failing test in `api/src/posts/posts.test.ts`: `POST /studio/posts` with a valid `slug` and `body` and no `title` responds 201 with `title` null. Then add tests:
  - `title` null on create: 201 with `title` null, and `GET /studio/posts/{id}` returns `title` null
  - `PATCH` with `title` "Hello" on an untitled post adds a title; `PATCH` with only `body` keeps `title` null
  - `title` `""` and `"   "`: 400 naming `title` with the readable "visible character" message; `title` 42: 400 with exactly one `errors` entry for `title`
  - `slug` null and `body` null on `PATCH`: 400, post unchanged
  - after each of these writes, the stored `title_from_body` (read in SQL) is NULL for a titled post and the function's result for an untitled one, so the database check never fires

  Rewrite the tests whose behaviour the spec changes: `{ title: null }` in "returns 400 for invalid value %j" becomes a test that `PATCH` with `title` null removes the title ("Title removed"); "lists each missing field for an empty object" now expects `slug` and `body` only. Make `title` `string | null` in `api/src/db/types.ts`, the store types and the `postgres-store.ts` mappings; `create` and `update` set `title_from_body` as in design.md §5 (`withLockedPost` reads `title` and `body`). Write the request `title` as one schema with `type: ['string', 'null']` and the owner response `title` as nullable (design.md §2); the public responses keep `title` a string until 4.3. Contract, red first in `api/src/openapi/contract.test.ts`: `Post.title`, `NewPost.title` and `PostChanges.title` allow null, and `NewPost` no longer lists `title` as required. Update the post fields line in `api/README.md`. Verify: tests pass. Mutation checks: putting `title` back in `required` breaks the first test; not clearing `title_from_body` when a title is added makes that `PATCH` a 500.
- [ ] 3.2 Add `displayTitle` to every owner response: create, read, list, change, publication, unpublication and tags. Start with a failing test in `posts.test.ts`: an untitled post with body "Went to the sea today. The water was cold." has `displayTitle` "Went to the sea today" from `GET /studio/posts/{id}`. Then add tests:
  - a titled post: `displayTitle` equals `title` on all seven routes
  - an untitled post: the same `displayTitle` from create, list, `PATCH`, `PUT /studio/posts/{id}/tags` and `DELETE /studio/posts/{id}/publication` as from `GET /studio/posts/{id}` (in `publication.test.ts` and `post-tags.test.ts` for their routes)
  - "Published later than created": an untitled post with an empty body and `created_at` set in SQL to 1 January 2027 shows "1 January 2027"; the response of `PUT /studio/posts/{id}/publication` shows the London date of its own `publishedAt` (the publication time is the database's, so the test formats that value), and so does a later `GET`
  - `PATCH` of the body changes `displayTitle` ("Body changed"); `PATCH` with `title` null gives the made-up one
  - `displayTitle` sent in `POST` or `PATCH`: 400, nothing created or changed

  Reads select `title_from_body`, never the body, for lists (design.md §5). Update the tests the spec changes: "Post fields" and "List item fields" in `posts.test.ts`, and "drops a field the store adds from every route that returns posts or tags" (its expected keys gain `displayTitle`). Update the contract test for the `Post` and `StudioPostSummary` properties, and `api/README.md`. Verify: tests pass. Mutation check: returning `title ?? ''` breaks the untitled tests.

## 4. Public routes and the site

- [ ] 4.1 Add `displayTitle` to `GET /posts`, `GET /posts/{slug}` and `GET /tags/{slug}/posts`. Start with a failing test in `api/src/posts/public-posts.test.ts`: a published untitled post whose body starts "Went to the sea today." has `displayTitle` "Went to the sea today" in `GET /posts`. Then add tests:
  - `GET /posts/{slug}` of an untitled post with an empty body, `published_at` set in SQL to `2026-12-27T23:30:00Z`: `displayTitle` "27 December 2026", the same as its list item
  - in `api/src/posts/tag-browsing.test.ts`: the untitled post's item in `GET /tags/go/posts` has the same `displayTitle`
  - a titled published post: `displayTitle` equals `title` on all three routes

  Update the "exactly these fields" tests the spec changes ("a published post responds 200 with exactly slug, title, body, publishedAt and tags" and "lists published posts newest first, as summaries, with no next page" in `public-posts.test.ts`, and "lists the published posts of a tag, newest first, with exactly slug, title, publishedAt and tags" in `tag-browsing.test.ts`) and the contract test for `PostSummary` and `PublicPost`. Update the `GET /posts` and `GET /posts/{slug}` rows in `api/README.md`. Verify: tests pass.
- [ ] 4.2 The site shows `displayTitle`. Every test in this task gives the fake API's post a `title` different from its `displayTitle` (for example "Raw title" and "Went to the sea today"), so none can pass while the page still reads `title`. Start with a failing Playwright test in `web/e2e/post.test.ts`: the page's `h1` is "Went to the sea today" and the whole body shows below it. Then add tests:
  - `web/e2e/home.test.ts`: the list link shows `displayTitle`
  - `web/e2e/metadata.test.ts`: `<title>27 December 2026 · Mandrii</title>` and `og:title` "27 December 2026" for a post with that `displayTitle`
  - the no-JavaScript test ("Server-rendered HTML") checks the `h1` is the display title

  Change `web/src/app/page.tsx` and `web/src/app/posts/[slug]/page.tsx`. Verify: `npm test -w @mandrii/web` passes, and `grep -rn "\.title" web/src` finds no read of a post's `title`.
- [ ] 4.3 Let the public `title` be null. Start with a failing test in `public-posts.test.ts`: the untitled post's item in `GET /posts` and `GET /posts/{slug}` has `title` null (record in the commit what the serializer sent before: `""` or a 500). Add the same check to `tag-browsing.test.ts`. Make `title` nullable in the public response schemas; contract test red first: `PostSummary.title` and `PublicPost.title` allow null. Change the fake API data in `web/e2e/` to send `title: null` for untitled posts. Verify: tests pass, and `web/` type-checks with the regenerated client.

## 5. The studio list

- [ ] 5.1 The studio list shows `displayTitle`, italic and muted when made up (design.md §8). Start with a failing Playwright test in `studio/e2e/list.test.ts`: the fake API lists a post with `title` null and `displayTitle` "Went to the sea today" and a post titled "Hello"; the first link reads "Went to the sea today" and has the accessible name "Untitled: Went to the sea today". Then add tests:
  - the untitled link's computed `font-style` is `italic` and its colour equals that of a `text-muted-foreground` element; "Hello" is upright, not that colour, and its accessible name is "Hello"
  - at 375 CSS pixels a long untitled display title wraps without sideways scrolling (extend the data of the phone-width test in `studio/e2e/layout.test.ts`)

  Change `studio/src/app/post-row.tsx`, with the visually hidden prefix as Tailwind's `sr-only`. Verify: `npm test -w @mandrii/studio` passes. Mutation checks: removing the prefix breaks the accessible-name test; removing `italic` breaks the style test.

## 6. Backlog and integration check

- [ ] 6.1 Update `docs/backlog.md`: remove the "Optional post titles" sub-item from the studio roadmap and renumber the rest; add "With the studio editor: for a post without a title, suggest a slug from its date" (design.md §9). Then run from the repo root: `npm ci`, `npm audit`, `npm test`, `npm run lint`, `npm run typecheck` and `openspec validate add-optional-post-titles --strict`. With `npm run dev`, create an untitled post with `curl` (README example), publish it, and check `displayTitle` on `GET /studio/posts`, `GET /posts` and the post page on the site, and the italic muted row in the studio. Run the Impeccable detector on the changed pages (the site's post page and home page, the studio list). Verify: all commands pass; their output goes in the commit message or the PR.

## Workflow follow-up

- Request a code review (`requesting-code-review`) covering the specs too, and fix its findings test first.
- Archive the change (`openspec-archive-change`) so the spec updates merge with the code.
- Open the PR and finish the branch (`finishing-a-development-branch`).
- Next change: the studio roadmap's search and status counts for the post list.
