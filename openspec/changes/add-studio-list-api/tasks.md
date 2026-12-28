# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module or export) before the code changes, and each task ends with a mutation check (break the new code, watch the test go red). Commit after each task. Tests need Docker running (`docker compose up -d --wait`).

Every task that changes a route or schema also regenerates the contract and the web client, because `npm test` checks both: `npm run openapi -w api`, `npm run openapi:validate -w api` and `npm run api-client -w web`. Each task ends with `npm test`, `npm run lint` and `npm run typecheck` passing.

## 1. Cursor values for any sort

- [ ] 1.1 Generalise `api/src/posts/cursor.ts` from a publication time to a sort value (design.md §4). This is a refactor: `Position` becomes `{ value: string | null; id: string }` and the public page reader keeps requiring a non-null value. Verify first that `cursor.test.ts`, `public-posts.test.ts` and `tag-browsing.test.ts` keep their assertions and pass unchanged (only the field name in test inputs may change). Then add failing unit tests in `cursor.test.ts` for the new rule:
  - a studio scope sorted by `publishedAt` round-trips a `null` value
  - `null` is rejected for `posts`, `tag:<slug>`, and studio scopes sorted by `updatedAt` or `createdAt`
  - a studio scope with a 100-character tag round-trips and encodes to at most 400 characters

  Verify: `npm test -w api -- src/posts/cursor.test.ts` passes with no database.

## 2. The studio list: summaries, last updated first

- [ ] 2.1 Change `GET /studio/posts` to the first page of summaries. Start with a failing test in `api/src/posts/posts.test.ts`: posts A, B, C created in that order, then A changed, give `items` A, C, B and `nextCursor` null ("Last updated first"). Then add tests:
  - each item has exactly `id`, `title`, `slug`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`, equal to `GET /studio/posts/{id}` without `body` ("List item fields")
  - a draft and a published post are both listed
  - no posts: `items: []`, `nextCursor: null`
  - 25 posts give 20 items and a string `nextCursor`

  Rewrite the old "List posts" tests (oldest first, full posts) for the new spec. Replace `PostStore.list()` with `listStudioPosts(query)` (no `body` selected, `LIMIT limit + 1`, sort value read as microsecond text), and switch every `store.list()` call in tests, including `leakyStore` in "internal fields never leave the server", to the new method. Encode `nextCursor` with the studio scope `studio:<status>:<tag>:<sort>:<order>`, defaults filled in (design.md §4). Add the summary and page response schemas. Update the `GET /studio/posts` row in `api/README.md`. Verify: `grep -rn "\.list()" api/src/posts` finds nothing, and the suite passes.

## 3. Paging

- [ ] 3.1 Follow the cursor and choose the page size. Start with a failing test: after 25 posts, `GET /studio/posts?cursor={nextCursor}` returns the other 5 with `nextCursor` null. Add `limit` and `cursor` to the studio querystring schema (reusing `PageQuery`'s definitions). Then add tests:
  - `limit=1` and `limit=100` on 101 posts: 1 and 100 items, each with a string `nextCursor`
  - 4 posts walked with `limit=2`: the second page is full and has `nextCursor` null
  - two posts with an identical `updated_at`, and two at `10:00:00.123456` and `10:00:00.123457` (set in SQL): each seen exactly once when walked with `limit=1`
  - post B deleted between pages: the next page starts with the post after B

  Verify: tests pass, and the `.123456`/`.123457` test fails when the cursor uses the millisecond `updatedAt` (mutation check).

## 4. Filters

- [ ] 4.1 Add `status`. Start with a failing test: two drafts and one published post, `GET /studio/posts?status=draft` lists the two drafts only. Then add tests:
  - a published-then-unpublished post is listed by `status=draft` and not by `status=published`
  - 3 drafts and 2 published posts walked with `status=draft&limit=2`: the 3 drafts, each once, and no published post

  Verify: tests pass.
- [ ] 4.2 Add `tag`. Start with a failing test: a draft and a published post with the tag "go" and a third post without it, `GET /studio/posts?tag=go` lists the first two. Then add tests:
  - `status=published&tag=go` lists only the published post
  - `tag=rust`, which no post carries: 200, `items: []`, `nextCursor: null`

  Reuse the tag subquery of the public list (design.md §3) without changing the public query's SQL or order. Verify: tests pass, and `tag-browsing.test.ts` and `public-posts.test.ts` pass unchanged.

## 5. Sorting

- [ ] 5.1 Add `sort=createdAt` and `order`. Start with a failing test: posts A, B, C created in that order, then A changed, `GET /studio/posts?sort=createdAt&order=asc` gives A, B, C. Then add tests: `sort=createdAt` (default `desc`) gives C, B, A; `sort=updatedAt&order=asc` gives B, C, A; and a walk with `order=asc&limit=1` over two posts with an identical `created_at` sees each once. Build the sort column and direction from a fixed map keyed by the validated values (design.md §3). Verify: tests pass.
- [ ] 5.2 Add `sort=publishedAt`, nulls last. Start with a failing test: A published 1 Jan, B 5 Jan, C never published, `GET /studio/posts?sort=publishedAt` gives B, A, C. Then add tests:
  - with `order=asc`: A, B, C
  - a post published on 1 Jan and then unpublished is placed by 1 Jan
  - 1 published and 3 never-published posts walked with `limit=2`: the first page holds the published post and one undated post, the second the other two, each post once (the cursor with a `null` value)
  - the same walk with `order=asc`

  Verify: tests pass, and the walk test fails when the `published_at IS NULL OR` branch is removed from the cursor condition (mutation check).

## 6. Parameter checks

- [ ] 6.1 Check the studio list's parameters. Start with a failing test: `GET /studio/posts?status=archived` responds 400 with `errors` naming `status` and a message listing the allowed values. Then add tests:
  - `tag=Not%20A%20Slug`, `sort=title`, `order=up`: 400 naming that parameter, with a readable message
  - `limit` of `0`, `101`, `010` and `abc`; `cursor=abc` and an empty `cursor`: 400 naming the parameter
  - a cursor from `?status=draft` sent to `GET /studio/posts`, `?status=published` and `?status=draft&sort=createdAt`: 400 naming `cursor`
  - a cursor from `GET /posts` sent to `GET /studio/posts`, and one from `GET /studio/posts` sent to `GET /posts`: 400 naming `cursor`
  - `?page=2`: 400 naming `page`; `?status=draft&status=published`: 400 naming `status`

  Tighten the schema (`additionalProperties: false`, enums, the slug pattern on `tag`) and add readable messages for `status`, `tag`, `sort` and `order` in `api/src/problem.ts`. Add a paging and filters section for `GET /studio/posts` to `api/README.md` (parameters, defaults, cursor scope, an example `curl`). Verify: tests pass, and `api/openapi.yaml` lists the six parameters with their enums and defaults on `listStudioPosts`.

## 7. Backlog and integration check

- [ ] 7.1 Update `docs/backlog.md`: remove the "With the studio list" item, and add title search and per-status counts for the studio list. Then run the full checks from the repo root (`npm ci`, `npm audit`, `npm test`, `npm run lint`, `npm run typecheck`, `openspec validate add-studio-list-api --strict`) and walk the README's `curl` example against `npm run dev -w api` with a few posts: a filtered, sorted walk ends with `nextCursor` null and lists each post once. Verify: all commands pass, and the output is in the task's commit message or the PR.

## Workflow follow-up

- Request a code review (`requesting-code-review`) and fix its findings test first.
- Archive the change (`openspec-archive-change`) so the posts spec updates merge with the code.
- Open the PR and finish the branch (`finishing-a-development-branch`).
- Next change: the studio app (`studio/`) with the post list page, built on this route.
