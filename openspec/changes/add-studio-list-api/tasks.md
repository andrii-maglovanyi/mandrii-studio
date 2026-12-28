# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module or export) before the code changes, and each task ends with a mutation check (break the new code, watch the test go red). Commit after each task. Tests need Docker running (`docker compose up -d --wait`).

Every task that changes a route or schema also regenerates the contract and the web client, because `npm test` checks both: `npm run openapi -w api`, `npm run openapi:validate -w api` and `npm run api-client -w web`. Each task ends with `npm test`, `npm run lint` and `npm run typecheck` passing.

Each new query parameter arrives with its schema, its readable message and a failing 400 test in the same task, so no task leaves a parameter unchecked.

## 1. Cursor values for any sort

- [x] 1.1 Generalise `api/src/posts/cursor.ts` from a publication time to a sort value (design.md §4). This is a refactor: `Position` becomes `{ value: string | null; id: string }`, `decodeCursor` takes `{ nullable }` from the caller, and the public routes pass `nullable: false`. Verify first that `cursor.test.ts`, `public-posts.test.ts` and `tag-browsing.test.ts` keep their assertions and pass unchanged (only the field name in test inputs may change). Then add a failing unit test in `cursor.test.ts`: a `null` value round-trips when decoded with `nullable: true`. Add guard tests, and prove each can fail by breaking the check it guards: `null` is rejected with `nullable: false`, and the longest scope, `studio:published:<100-character tag>:publishedAt:desc`, encodes to at most 400 characters and round-trips. Update the "about 270" length comment in `cursor.ts` to the measured longest cursor. Verify: `npm test -w api -- src/posts/cursor.test.ts` passes with no database.

## 2. The studio list: summaries, last updated first

- [x] 2.1 Replace `PostStore.list()` with `listStudioPosts(query)` and the new response shape. Start with a failing test in `api/src/posts/posts.test.ts`: `GET /studio/posts` responds with `nextCursor` null, and each item has exactly `id`, `title`, `slug`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`, equal to `GET /studio/posts/{id}` without `body` ("List item fields"). Then:
  - Build `ownerPostFields`, `StudioPostSummaryResponse`, the page schema and `PostResponse` from it (design.md §2). In `api/src/openapi/components.ts` replace `PostList` with `StudioPostSummary` and `StudioPostPage`, and update `api/src/openapi/contract.test.ts`: the 15 names, `StudioPostPage` items → `StudioPostSummary`, `StudioPostSummary.tags` → `Tag` (this assertion goes red before the schema change).
  - The store method selects no `body`, keeps today's order for now (`created_at, id`), and has no limit yet.
  - Move every caller to the new method. Storage checks that compared `store.list()` with full posts compare ids instead, or read the post with `GET /studio/posts/{id}`, since summaries have no `body`. Rewrite for the new shape the tests whose behaviour the spec changes: `leakyStore` in "internal fields never leave the server", the `store.list()` checks in `posts.test.ts`, the `{ items: [keep] }` assertion after a delete and the `{ items: [] }` assertion after a rejected NUL title, and the fake store in `logging.test.ts` "keep the code and constraint…" (it overrides the new method).

  Verify: `grep -rnE "\.list\(\)|\blist:" api/src --exclude-dir=contact` finds nothing, the "internal fields" test still fails when the response schema lets an extra field through (mutation check), and the suite passes.
- [x] 2.2 Order and page. Start with a failing test: posts A, B, C created in that order, then A changed, give `items` A, C, B ("Posts exist"). Then add tests:
  - a draft and a published post are both listed
  - no posts: `items: []`, `nextCursor: null`
  - 25 posts give the 20 last updated and a string `nextCursor`

  Sort by `updated_at DESC, id DESC`, read `limit + 1` rows with the default 20 as a code constant, read the sort value as microsecond text, and encode `nextCursor` with the scope `studio:<status>:<tag>:<sort>:<order>`, defaults filled in (design.md §4). The route doesn't read `cursor` yet (no querystring schema until 3.1), so following a cursor returns the first page again; that is what lets 3.1's paging test go red. Remove "orders posts with the same created_at by id" (the old order; "Same sort time" in 3.1 replaces it). Update the route's 200 description, operation summary and the `GET /studio/posts` row in `api/README.md`. Verify: tests pass, suite green.

## 3. Paging

- [x] 3.1 Follow the cursor and choose the page size. Start with a failing test: after 25 posts, `GET /studio/posts?cursor={nextCursor}` returns the other 5 with `nextCursor` null. Add `limit` and `cursor` to a studio querystring schema with `additionalProperties: false`, reusing `PageQuery`'s definitions and messages. Then add tests:
  - `limit=1` and `limit=100` on 101 posts: 1 and 100 items, each with a string `nextCursor`
  - 4 posts walked with `limit=2`: the second page is full and has `nextCursor` null
  - two posts with an identical `updated_at`, and two at `10:00:00.123456` and `10:00:00.123457` (set in SQL): each seen exactly once when walked with `limit=1`
  - post B deleted between pages: the next page starts with the post after B
  - `limit` of `0`, `101`, `010` and `abc`, `cursor=abc` and an empty `cursor`: 400 naming the parameter
  - `?page=2`: 400 naming `page`

  Contract, red first in `api/src/openapi/contract.test.ts`: the 400 test covers `GET /studio/posts`, and "keeps path and query parameters expanded" lists `limit` and `cursor` for it, each description naming its default. Then add 400 to the route's documented `errors()`, and give the studio copies of `limit` and `cursor` their own descriptions without changing `PageQuery` (design.md §1). Verify: tests pass, the public operations in `api/openapi.yaml` are unchanged, and the `.123456`/`.123457` test fails when the cursor uses the millisecond `updatedAt` (mutation check).

## 4. Filters

- [x] 4.1 Add `status`. Start with a failing test: two drafts and one published post, `GET /studio/posts?status=draft` lists the two drafts only. Then add tests:
  - a published-then-unpublished post is listed by `status=draft` and not by `status=published`
  - 3 drafts and 2 published posts walked with `status=draft&limit=2`: the 3 drafts, each once, and no published post
  - `status=archived` and `status=draft&status=published`: 400 naming `status` with "must be one of: draft, published"
  - a cursor from `?status=draft` sent to `GET /studio/posts` and to `?status=published`: 400 naming `cursor` (the scope includes `status`)

  Extend the expanded-parameters contract assertion with `status`, red first. Use `Type.Enum` and add the `enum` keyword branch to `messageOf` in `api/src/problem.ts` (design.md §1). Verify: tests pass, and the message test fails when the branch is removed (mutation check).
- [ ] 4.2 Add `tag`. Start with a failing test: a draft and a published post with the tag "go" and a third post without it, `GET /studio/posts?tag=go` lists the first two. Then add tests:
  - `status=published&tag=go` lists only the published post
  - `tag=rust`, which no post carries: 200, `items: []`, `nextCursor: null`
  - `tag=Not%20A%20Slug`, `tag=%00`, a 101-character tag and `tag=go&tag=rust`: 400 naming `tag` with the slug message
  - a cursor from `?tag=go` sent to `?tag=rust`: 400 naming `cursor`

  Reuse the tag subquery of the public list (design.md §3) without changing the public query's SQL or order. Extend the expanded-parameters contract assertion with `tag`, red first. Add `tag` to `patternMessages` and rename `pagingParameters` to `queryParameters` with `tag` in it (design.md §1). Verify: the 101-character and repeated-`tag` tests fail without `tag` in that set (mutation check), and tests pass, and `tag-browsing.test.ts` and `public-posts.test.ts` pass unchanged.

## 5. Sorting

- [ ] 5.1 Add `sort` (`updatedAt`, `createdAt`) and `order`. Start with a failing test: posts A, B, C created in that order, then A changed, `GET /studio/posts?sort=createdAt&order=asc` gives A, B, C. Then add tests:
  - `sort=createdAt` (default `desc`) gives C, B, A; `sort=updatedAt&order=asc` gives B, C, A
  - a walk with `order=asc&limit=1` over two posts with an identical `created_at` sees each once
  - `sort=title` and `order=up`: 400 naming the parameter with the allowed values
  - a cursor from `?status=draft` sent to `?status=draft&sort=createdAt`, and one from `?order=asc` sent to `GET /studio/posts`: 400 naming `cursor`

  Extend the expanded-parameters contract assertion with `sort` and `order`, red first. Build the sort column and direction from a fixed map keyed by the enum values (design.md §3). Verify: tests pass.
- [ ] 5.2 Add `sort=publishedAt`, nulls last. Start with a failing test: A published 1 Jan, B 5 Jan, C never published, `GET /studio/posts?sort=publishedAt` gives B, A, C. Then add tests:
  - with `order=asc`: A, B, C
  - a post published on 1 Jan and then unpublished is placed by 1 Jan
  - 1 published and 3 never-published posts walked with `limit=1`, once with `desc` and once with `asc`: the published post first, then one never-published post per page, each post once ("Paging through posts never published")

  Verify: tests pass. Mutation checks: removing the `published_at IS NULL OR` branch makes the `desc` walk lose the undated posts after the first page, and removing the `IS NULL AND id <cmp>` branch makes it repeat or skip undated posts.

## 6. Shared cursor rules and docs

- [ ] 6.1 Guard tests for the rules that span the options, and the docs. Each test may pass at once, because 2.2 to 5.2 built the scope; prove each can fail by breaking the code it guards, and say so in the commit:
  - a cursor from `GET /studio/posts` sent to `?sort=updatedAt&order=desc`: 200 with the next page ("Defaults are the same query"); fails when the scope uses the raw query instead of filled-in defaults
  - a cursor from `GET /posts` sent to `GET /studio/posts`, and one from `GET /studio/posts` sent to `GET /posts`: 400 naming `cursor`; fails when either route skips the scope check

  Add a paging and filters section for `GET /studio/posts` to `api/README.md` (parameters, defaults, cursor scope, an example `curl`). Verify: tests pass, and the contract tests from 3.1 to 5.1 cover all six parameters on `listStudioPosts`.

## 7. Backlog and integration check

- [ ] 7.1 Update `docs/backlog.md`: remove the "With the studio list" item, and add title search and per-status counts for the studio list. Then run the full checks from the repo root (`npm ci`, `npm audit`, `npm test`, `npm run lint`, `npm run typecheck`, `openspec validate add-studio-list-api --strict`) and walk the README's `curl` example against `npm run dev -w api` with a few posts: a filtered, sorted walk ends with `nextCursor` null and lists each post once. Verify: all commands pass, and the output is in the task's commit message or the PR.

## Workflow follow-up

- Request a code review (`requesting-code-review`) and fix its findings test first.
- Archive the change (`openspec-archive-change`) so the posts and api-contract spec updates merge with the code.
- Open the PR and finish the branch (`finishing-a-development-branch`).
- Next change: the studio app (`studio/`) with the post list page, built on this route.
