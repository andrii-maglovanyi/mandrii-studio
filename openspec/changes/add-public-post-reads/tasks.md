# Tasks

Every task is test first: the named test fails on an assertion before the code changes, and then each task gets a mutation check (break the code, watch the test go red). Commit after each task. Tests need Docker running (`docker compose up -d --wait`).

## 1. Owner routes under `/studio`

- [x] 1.1 Move the owner routes. Start with a failing route-table test in `api/src/posts/posts.test.ts`, using `app.hasRoute`: every owner route exists under `/studio` (`GET`/`POST /studio/posts`, `GET`/`PATCH`/`DELETE /studio/posts/:id`, `PUT`/`DELETE /studio/posts/:id/publication`, `PUT /studio/posts/:id/tags`), and none of them exists at the old `/posts` path. Also add a test that `POST /studio/posts` responds 201 with `Location: /studio/posts/{id}`. Split `routes.ts` into `studio-routes.ts` (registered with `{ prefix: '/studio' }`) and `public-routes.ts` (`GET /tags`, `GET /tags/:slug/posts`, unchanged so far).
  - Move these call sites to `/studio/...`:
    - `api/src/testing/post-helpers.ts`
    - every owner call in `posts.test.ts`, `publication.test.ts`, `post-tags.test.ts`, `post-tags-concurrency.test.ts`, `deadlock.test.ts`, `timestamps.test.ts` and `tag-browsing.test.ts`
    - in `problem.test.ts`, the `POST /posts` cases (lines 30, 48, 137, 178/182, 193, 220) and the 101-character id at line 291
    - `request-id.test.ts:122`
    - in `logging.test.ts`, lines 169 (its failing store implements `list`, the owner list), 181 and 183
    - `server.test.ts:187` (`` `${url}/posts` ``)
    - temporarily `contact/rate-limit.test.ts:47`, until `GET /posts` exists again in 4.1
  - These stay on public paths: `logging.test.ts:101/105` (query-string redaction) and the malformed-URL fixtures `/posts/%E0%A4%A` in `problem.test.ts` and `request-id.test.ts`. The `/posts` matches in the health, schema and shutdown tests are import paths.
  - Update `api/README.md`: the owner rows of the endpoint table, the post-fields note (line 92), and the curl walkthrough (lines 100-107). Update the owner paths in `docs/backlog.md` (the trailing-slash, `text/plain` and `PATCH`/`PUT` `updatedAt` entries).
  - Verify: the route-table test passes. `grep -rnE "(POST|PATCH|PUT|DELETE)'?, (url: )?['\`]/posts|url\}/posts" api/src` finds nothing (today it finds 77 lines in 12 files). Owner `GET` calls left on `/posts` can't hide: until 4.1 no `GET /posts` route exists, and `GET /posts/{id}` reaches the public slug route and gets 404, so the suite fails. `npm test`, `npm run lint` and `npm run typecheck` pass.

## 2. One published post by slug

- [x] 2.1 Add `GET /posts/:slug`. Start with a failing test in a new `api/src/posts/public-posts.test.ts`: a published post responds 200 with exactly `slug`, `title`, `body`, `publishedAt` and `tags`. Then add tests for:
  - a draft and an unpublished post: 404 with the same `title` as an unknown slug, and a `detail` that doesn't say whether the post exists
  - an unknown slug, `Not%20A%20Slug` and `%00`: 404
  - a 101-character slug: 414

  Add `getPublishedPost` to `PostStore` and the Postgres store, plus `PublicPostResponse`. Add the row to `api/README.md`. Verify: the new tests pass and the suite stays green.

## 3. Cursor

- [ ] 3.1 Add `api/src/posts/cursor.ts` (encode a scope and position; decode against an expected scope). Start with a failing unit test, `cursor.test.ts`: `{ scope: 'posts', publishedAt: '2026-01-05T10:00:00.123456Z', id }` round-trips unchanged. Then add tests:
  - decoding accepts a leap day (`2028-02-29T...`) and a `tag:<slug>` scope with a 100-character slug
  - decoding rejects `abc`, an empty string, base64url of non-JSON, a JSON array, extra or missing keys, a scope other than the expected one, an uppercase or malformed uuid, `t` without six fractional digits, year `0000`, an impossible date (`2026-02-30T...`), and input over 400 characters

  Verify: `npm test -w api -- src/posts/cursor.test.ts` passes with no database.

## 4. Public post list

- [ ] 4.1 Add `GET /posts` (first page only). Start with a failing test in `public-posts.test.ts`: posts published on 1 Jan and 5 Jan plus a draft give `items` of 5 Jan then 1 Jan, each with exactly `slug`, `title`, `publishedAt` and `tags`, and `nextCursor` null. Then add tests:
  - no published posts: `items: []`, `nextCursor: null`
  - an unpublished post leaves the list
  - 25 posts give 20 items and a string `nextCursor`

  Add `listPublishedPosts(page)` to the store (`LIMIT limit + 1`, `t` read as microsecond text) and the page response schema. Move `contact/rate-limit.test.ts:47` back to `GET /posts`. Add the row to `api/README.md`. Verify: tests pass, suite green.
- [ ] 4.2 Follow the cursor and choose the page size. Start with a failing test: after 25 posts, `GET /posts?cursor={nextCursor}` returns the other 5 with `nextCursor` null. Add a querystring schema with `limit` and `cursor` as optional strings, without patterns yet. Then add tests:
  - `limit=2` on 3 posts
  - `limit=1` and `limit=100` on 101 posts: 1 and 100 items, each with a string `nextCursor`
  - 4 posts walked with `limit=2`: the second page is full and has `nextCursor` null
  - two posts with an identical `published_at`, and two at `10:00:00.123456` and `10:00:00.123457`: each seen exactly once when walked with `limit=1`
  - post B unpublished between pages: the next page starts after B

  Set the times directly in SQL in the test. Verify: tests pass, and the `.123456`/`.123457` test fails when the cursor uses `publishedAt` milliseconds (mutation check).
- [ ] 4.3 Check paging parameters. Start with a failing test: `GET /posts?limit=0` responds 400 with `errors` naming `limit` and the readable message. Then add tests:
  - `limit` of `101`, `010`, `-1`, `1.5`, `abc` and empty
  - `cursor=abc`, an empty `cursor`, and a cursor that decodes to a non-position or to year 0000: 400 naming `cursor`
  - a cursor from a tag's list sent to `GET /posts`: 400 naming `cursor`
  - `?page=2`: 400 naming `page`
  - `?limit=1&limit=2`: 400 naming `limit`

  Tighten the schema (patterns, `additionalProperties: false`) and add `limit` and `cursor` to `patternMessages` in `problem.ts`. Verify: tests pass, suite green.

## 5. Paged posts of a tag

- [ ] 5.1 Page `GET /tags/:slug/posts`. Start with a failing test in `api/src/posts/tag-browsing.test.ts`: the existing 1 Jan/5 Jan case also has `nextCursor` null. Then add tests:
  - 3 posts with `limit=2`: two pages, the second with `nextCursor` null
  - a cursor whose following posts were unpublished: 200 with `items: []`
  - no cursor and no published post: still 404
  - `%00` and `Not%20A%20Slug` with a well-formed cursor: 404
  - a cursor from `GET /posts` or from another tag: 400 naming `cursor`
  - `?limit=0`: 400 naming `limit`

  Change `listPublishedPostsWithTag(tagSlug, page)` to share the paging query with 4.1, and check in the order design.md decision 6 gives. Update the row in `api/README.md`. Verify: tests pass, suite green.

## 6. Docs and full checks

- [ ] 6.1 Write the paging section in `api/README.md`: `limit` (1 to 100, default 20), `cursor`, `nextCursor` (`null` on the last page), the cursor is opaque and works only on the list that issued it, and which inputs get 400. Remove the "Public post list and post by slug" backlog item from `docs/backlog.md`. Verify: `npm test`, `npm run lint`, `npm run typecheck` and `openspec validate --all --strict` all pass.

## Workflow follow-up

- `requesting-code-review` after the build.
- Archive with `openspec-archive-change`, then `finishing-a-development-branch` and a PR.
