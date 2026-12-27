# Tasks

Every task ends with `npm test`, `npm run lint` and `npm run typecheck` passing, and is committed on its own. A test that passes before its code exists is proved able to fail by breaking the code once. Routes that take an id get a test for an unknown UUID, for "abc" and for `%00`.

## 1. Post representation and locked writes

- [x] 1.1 Add `publishedAt` and `tags` to the post, read in one statement (design §5). Start with failing tests in `api/src/posts/posts.test.ts`, red from assertions (stub `toPost` to return wrong values first): "a new draft has `publishedAt` null and `tags` as an empty array", "a post with `published_at` set shows it as `publishedAt`", "a post with two tags (linked through the database) shows both on list, read and change, sorted by lowercase name" with mixed-case names, and "a draft serialises `publishedAt` as null". Extend `Post`, `PostResponse`, the read statement and `leakyStore()`; update the "Post fields" test to nine fields. Verify the tests pass.
- [x] 1.2 Prove the read count. Add a test-only helper in `api/src/testing/database.ts` that builds a Kysely over the test URL with a `log` callback recording statements and parameters. Start with the failing test "`GET /posts` for three tagged posts runs one query, and for ten still one". Verify it passes.
- [x] 1.3 Introduce `withLockedPost` (design §2) and move `update` onto it, with the shared `postId` guard. This is a refactor that keeps the existing `PATCH` assertions, so it starts from green. Add one test that starts red: "a `PATCH` waits while another transaction holds the post's row and then succeeds" (observe the wait through `pg_stat_activity`, add a helper `waitUntilBlocked()` in `api/src/testing/`). Verify the whole `posts` suite passes.

## 2. Publication

- [x] 2.1 `PUT /posts/{id}/publication` (design §2). Start with the failing tests "draft is published with `publishedAt` and `updatedAt` set", "already published changes nothing", "unknown id, 'abc' and `%00` return 404". Add `publish` to `PostStore`, the store and the route. Verify the tests pass.
- [x] 2.2 `DELETE /posts/{id}/publication`. Start with the failing tests "published post becomes a draft and keeps `publishedAt`", "unpublish repeated returns 204 and changes nothing", "republished post keeps the first `publishedAt`", "unknown id, 'abc' and `%00` return 404", and "publish while another transaction holds the row waits and then reports the state it left". Add `unpublish` and the route. Verify the tests pass.

## 3. Slug freeze

- [x] 3.1 Freeze the slug of a published post (design §3 and §8). Start with the failing tests "different slug on a published post returns 409 and changes nothing", "same slug on a published post returns 200", "other fields of a published post can change", "slug of an unpublished post can change", and the lock-controlled test: publish in a second open transaction, start `PATCH` with a new slug, wait until it is blocked, commit, and expect 409 and the old slug. Verify the tests pass. Prove the lock-controlled test can fail by moving the check before the lock.

## 4. Tags on a post

- [x] 4.1 Tag names and slugs as pure functions in `api/src/tags/names.ts` (design §4). Start with failing unit tests in `names.test.ts` against a stub that returns its input: whitespace trimming and collapsing, "Machine Learning" to `machine-learning`, "Café au lait" to `cafe-au-lait`, "C++" and "C#" both to `c`, "???" and "Київ" to an empty slug, "Łódź" to `odz` and "Straße" to `stra-e` (pins the lossy cases), 50 and 51 code points (including an emoji counted as one), and a 120-character name whose cut falls on a hyphen gives a slug of at most 100 characters without a trailing hyphen. Verify the tests pass.
- [x] 4.2 Field errors for code-level rejections (design §4). Start with the failing test in `problem.test.ts`: `sendRejectedProblem` with a list of `{ field, message }` produces a 400 problem whose `errors` has them, and logs one line. Extend the helper. Verify the existing problem tests still pass.
- [x] 4.3 `PUT /posts/{id}/tags`, basic replacement (design §6). Start with the failing tests "tags are set and sorted", "a list replaces the old tags and the unused tag still exists", "the empty list clears", "unknown id, 'abc' and `%00` return 404 and create no tag", "invalid body returns 400 and changes nothing" (missing `tags`, not an array, more than 20 names, extra field) and "an item that isn't a string, is over 200 characters or has NUL names `tags.N`". Add the `TagsBody` schema, `setTags` under `withLockedPost`, and the route. Verify the tests pass.
- [x] 4.4 Matching, limits and idempotence. Start with the failing tests "a name matches an existing tag by slug and keeps its stored name", "accents and punctuation give `cafe-au-lait`", "the same tags again leave `updatedAt` alone", "`???`, `Київ`, blank and 51 code points return 400 naming `tags.0` and create nothing", "five tags pass", "six distinct slugs return 400 naming `tags` and create nothing", "duplicates by slug count once". Verify the tests pass.
- [x] 4.5 Name clash. Start with the failing test "a tag `foo-old` named 'Foo' exists and setting `['foo']` returns 409, creates nothing and keeps the old tags". Roll back and answer `name_taken` when a name has no row after the insert, and the route answers 409 (design §6). Verify it passes, and that removing the missing-row check makes it fail.
- [x] 4.6 Concurrency and rollback (design §6 and §8). Start with the failing tests, using open transactions and `waitUntilBlocked()`: "a failure while linking leaves no new tag and the old tags" (trigger on `post_tags`; red first by removing the transaction), "a tag being created in an open transaction makes the request wait, then succeed with one tag", "a row lock held on the post makes a tag request wait", "tag slugs are inserted in sorted order for `['b','a']`" (query log) and the 20-pair opposite-order stress test. Verify the tests pass, and prove each can fail by removing `ON CONFLICT`, `FOR UPDATE` and the sort in turn, and by giving `ON CONFLICT` a `(slug)` target (the stress test fails: design §6) (the stress test may not fail every time; the sorted-order assertion must).

## 5. Public tag reads

- [x] 5.1 `GET /tags` (design §7). Start with the failing tests "lists tags with published post counts", "mixed-case names sort as apple, Banana, cherry", "a tag only on drafts is not listed", "no tags returns an empty list", "unpublishing the last post removes the tag from the list". Add `listPublicTags`, its response schema and the route. Verify the tests pass.
- [x] 5.2 `GET /tags/{slug}/posts`. Start with the failing tests "published posts of a tag, newest first, with exactly slug, title, publishedAt and tags", "posts published in the same instant keep a stable order", "unknown tag returns 404", "draft-only tag returns the same status, title and detail as unknown", "`Not%20A%20Slug` and `%00` return 404 without a database error", "a 101-character slug returns 414 problem+json". Add `listPublishedPostsWithTag` with the slug guard, and the route. Verify the tests pass.
- [ ] 5.3 A guard that no public query can show a draft: one test that creates a draft and a published post sharing a tag, calls both public routes, and asserts that no response contains the draft's slug or title. Prove it can fail by removing the `published` filter from one query. Verify it passes.

## 6. Docs and final checks

- [ ] 6.1 Document the new routes in `api/README.md` (publish, unpublish, tags, the two public reads, with a `curl` example for each) and verify each command works against `npm run dev` with the local database. Add backlog lines to `docs/backlog.md`: the public post list and post by slug (before the 26 Jan contract), transliteration of non-Latin tag names (Ukrainian first), tag cleanup, and a stored slug apart from the name's letters if punctuation clashes ever matter.
- [ ] 6.2 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate --all --strict` from the repo root and verify all pass, with the output in the final report. Check broadly that nothing else builds a `Post` or a `PostStore` by hand (`grep` for `PostStore`, `status: 'draft'` and `leakyStore` across `api/` and the docs).

## Workflow follow-up

- Request a code review, then archive the change so the spec updates merge with the code. The `tags` main spec's Purpose still says the tag API comes later. Edit it at the archive step, if the user asks for that edit.
- Then finish the branch.
