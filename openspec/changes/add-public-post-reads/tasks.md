# Tasks

Every task is test first: the named test fails on an assertion before the code changes, and then each task gets a mutation check (break the code, watch the test go red). Commit after each task. Tests need Docker running (`docker compose up -d --wait`).

## 1. Owner routes under `/studio`

- [ ] 1.1 Move the owner routes. Start with a failing test in `api/src/posts/posts.test.ts`: `POST /studio/posts` responds 201 with `Location: /studio/posts/{id}`, and `POST /posts`, `PATCH /posts/{id}` and `DELETE /posts/{id}` respond 404 problem+json. Then switch `api/src/testing/post-helpers.ts` and every test that calls an owner route (posts, publication, post-tags, concurrency, deadlock, timestamps, tag-browsing, problem, logging, request-id, shutdown, server, rate-limit, health, schema) to `/studio/...`. Split `routes.ts` into `studio-routes.ts` (registered with `{ prefix: '/studio' }`) and `public-routes.ts` (`GET /tags`, `GET /tags/:slug/posts`, unchanged so far). Update the owner rows in `api/README.md`. Verify: `grep -rn "'/posts\|\`/posts" api/src` shows no owner request left on `/posts`, and `npm test`, `npm run lint` and `npm run typecheck` pass.

## 2. One published post by slug

- [ ] 2.1 Add `GET /posts/:slug`. Start with a failing test in a new `api/src/posts/public-posts.test.ts`: a published post responds 200 with exactly `slug`, `title`, `body`, `publishedAt` and `tags`. Then add tests for a draft and an unpublished post (404 with the same `title` as an unknown slug, and a `detail` that doesn't say whether the post exists), an unknown slug, `Not%20A%20Slug` and `%00` (404), and a 101-character slug (414). Add `getPublishedPost` to `PostStore` and the Postgres store, plus `PublicPostResponse`. Add the row to `api/README.md`. Verify: the new tests pass and the suite stays green.

## 3. Cursor

- [ ] 3.1 Add `api/src/posts/cursor.ts` (encode and decode a position). Start with a failing unit test, `cursor.test.ts`: a position with microseconds (`2026-01-05T10:00:00.123456Z`) round-trips unchanged. Then add tests that decoding rejects `abc`, an empty string, base64url of non-JSON, a JSON array, extra or missing keys, an uppercase or malformed uuid, `t` without six fractional digits, an impossible date (`2026-02-30T...`) and input over 200 characters. Verify: `npm test -w api -- src/posts/cursor.test.ts` passes, with no database needed.

## 4. Public post list

- [ ] 4.1 Add `GET /posts` (first page only). Start with a failing test in `public-posts.test.ts`: posts published on 1 Jan and 5 Jan plus a draft give `items` of 5 Jan then 1 Jan, each with exactly `slug`, `title`, `publishedAt` and `tags`, and `nextCursor` null. Then add tests for no published posts (`items: []`, `nextCursor: null`), an unpublished post leaving the list, and 25 posts giving 20 items and a string `nextCursor`. Add `listPublishedPosts(page)` to the store (`LIMIT limit + 1`, `t` read as microsecond text) and the page response schema. Add the row to `api/README.md`. Verify: tests pass, suite green.
- [ ] 4.2 Follow the cursor. Start with a failing test: after 25 posts, `GET /posts?cursor={nextCursor}` returns the other 5 with `nextCursor` null. Then add tests: `limit=2` on 3 posts; 4 posts walked with `limit=2` (the second page is full and has `nextCursor` null); two posts with an identical `published_at`, and two posts 1 µs apart, each seen exactly once when walked with `limit=1`; post B unpublished between pages, so the next page starts after B. Set the times directly in SQL in the test. Verify: tests pass, and the 1 µs test fails when the cursor uses `publishedAt` milliseconds (mutation check).
- [ ] 4.3 Check paging parameters. Start with a failing test: `GET /posts?limit=0` responds 400 with `errors` naming `limit`. Then add `101`, `-1`, `1.5`, `abc` and empty `limit`; `cursor=abc`, empty `cursor`, and a cursor that decodes to a non-position (400 naming `cursor`); `?page=2` (400 naming `page`); `?limit=1&limit=2` (400 naming `limit`). Add the querystring schema and the `> 100` check. Verify: tests pass, suite green.

## 5. Paged posts of a tag

- [ ] 5.1 Page `GET /tags/:slug/posts`. Start with a failing test in `api/src/posts/tag-browsing.test.ts`: the existing 1 Jan/5 Jan case also has `nextCursor` null. Then add tests: 3 posts with `limit=2` (two pages, the second with `nextCursor` null); a cursor whose following posts were unpublished gives 200 with `items: []`; no cursor and no published post is still 404; `?limit=0` gives 400 naming `limit`. Change `listPublishedPostsWithTag(tagSlug, page)` to share the paging query with 4.1. Update the row in `api/README.md`. Verify: tests pass, suite green.

## 6. Docs and full checks

- [ ] 6.1 Write the paging section in `api/README.md`: `limit` (1 to 100, default 20), `cursor`, `nextCursor` (`null` on the last page), the cursor is opaque, and which inputs get 400. Remove the "Public post list and post by slug" backlog item from `docs/backlog.md`. Verify: `npm test`, `npm run lint`, `npm run typecheck` and `openspec validate --all --strict` all pass, and a manual `curl` against `npm run dev -w api` walks two pages of `GET /posts?limit=1`.

## Workflow follow-up

- Independent review of this plan before apply (`requesting-code-review` after build).
- Archive with `openspec-archive-change`, then `finishing-a-development-branch` and a PR.
