# Tasks

Every task ends with `npm test`, `npm run lint` and `npm run typecheck` passing, and is committed on its own. A test that passes before its code exists is proved able to fail by breaking the code once.

## 1. Post representation

- [ ] 1.1 Add `publishedAt` and `tags` to the post. Start with failing tests in `api/src/posts/posts.test.ts`, written against a stub that returns wrong values so the failures are assertions: "a new draft has `publishedAt` null and `tags` as an empty array" and "a post with `published_at` set shows it as `publishedAt`" (insert the row through the database). Extend `Post`, `PostResponse`, `toPost` and the select columns (design §6). Update the "Post fields" test to the new nine fields, and the `leakyStore()` stub. Verify the tests pass and the `Post fields` scenario holds on create, list, read and change.
- [ ] 1.2 Load tags with posts in one extra query (design §6). Start with the failing test "a post with two tags lists, reads and changes with both tags sorted by name" (link the tags through the database) and a test that counts the queries `GET /posts` makes for three posts with tags, which must not grow with the number of posts. Verify both pass.

## 2. Publication

- [ ] 2.1 `PUT /posts/{id}/publication` (design §2). Start with the failing tests "draft is published", "already published changes nothing" (same `publishedAt` and `updatedAt`), "post does not exist returns 404" for an unknown id and for a malformed id. Add `publish` to `PostStore`, the store and the route. Verify the tests pass.
- [ ] 2.2 `DELETE /posts/{id}/publication`. Start with the failing tests "published post becomes a draft and keeps `publishedAt`", "unpublish repeated returns 204 and changes nothing", "republished post keeps the first `publishedAt`", "unknown id returns 404". Add `unpublish` and the route. Verify the tests pass.

## 3. Slug freeze

- [ ] 3.1 Freeze the slug of a published post (design §3). Start with the failing tests "different slug on a published post returns 409 and changes nothing", "same slug on a published post returns 200", "other fields of a published post can change", "slug of an unpublished post can change", and a race test where a publish and a slug change run at the same time, after which the post is never published with the new slug. Change `update` to the one-statement form. Verify the tests pass, and prove the race test can fail by temporarily moving the check out of the statement.

## 4. Tags on a post

- [ ] 4.1 Tag names and slugs as pure functions in `api/src/tags/names.ts` (design §4). Start with failing unit tests in `names.test.ts`: whitespace trimming and collapsing, "Machine Learning" to `machine-learning`, "Café au lait" to `cafe-au-lait`, "C++" and "C#" both to `c`, "???" and "   " rejected, 50 and 51 characters, NUL rejected, a very long name cut to a valid slug. Start from a stub that returns the input unchanged. Verify the tests pass.
- [ ] 4.2 `PUT /posts/{id}/tags` for new and existing tags, in one transaction with the row lock (design §5). Start with the failing tests "tags are set and sorted", "a list replaces the old tags and keeps the unused tag", "the empty list clears", "the same tags again leave `updatedAt` alone", "a name matches an existing tag by slug", "unknown post returns 404 and creates no tag", "invalid body returns 400 and changes nothing" (missing `tags`, non-string item, extra field). Add the `TagsBody` schema, `setTags` and the route. Verify the tests pass.
- [ ] 4.3 Limits and bad names. Start with the failing tests "five tags pass", "six tags return 400 and create nothing", "duplicates by slug count once", "names with no letter or digit, 51 characters or NUL return 400". Verify the tests pass and the problem body names `tags`.
- [ ] 4.4 Concurrency and rollback (design §5 and §8). Start with the failing tests "a failure while linking leaves no new tag and the old tags" (a trigger on `post_tags` that raises for one slug, dropped in `afterEach`; red first by removing the transaction), "two posts getting the same new tag at once both succeed with one tag" and "two lists set on one post at once leave exactly one of them". Verify the tests pass, and prove the last two can fail by removing `ON CONFLICT DO NOTHING` and `FOR UPDATE` in turn.

## 5. Public tag reads

- [ ] 5.1 `GET /tags` (design §7). Start with the failing tests "lists tags with published post counts sorted by name", "a tag only on drafts is not listed", "no tags returns an empty list", "unpublishing the last post removes the tag from the list". Add `listPublicTags`, its response schema and the route. Verify the tests pass.
- [ ] 5.2 `GET /tags/{slug}/posts`. Start with the failing tests "published posts of a tag, newest first, with exactly slug, title, publishedAt and tags", "posts published in the same instant keep a stable order", "unknown tag returns 404", "draft-only tag returns the same status and title as unknown", "an invalid slug returns 404". Add `listPublishedPostsWithTag` and the route. Verify the tests pass.
- [ ] 5.3 A guard that no public query can show a draft: one test that creates a draft and a published post sharing a tag, then calls both public routes and asserts that no response contains the draft's slug or title. Prove it can fail by removing the `published` filter from one query. Verify the test passes.

## 6. Docs and final checks

- [ ] 6.1 Document the new routes in `api/README.md` (publish, unpublish, tags, the two public reads, with a `curl` example for each) and verify each documented command works against `npm run dev` with the local database. Add backlog entries to `docs/backlog.md` for the public post list and post by slug (before the 26 Jan contract), tag cleanup, and a stored slug apart from the name if punctuation clashes ever matter.
- [ ] 6.2 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate --all --strict` from the repo root and verify all pass with the output pasted in the final report. Check broadly that nothing else builds a `Post` or a `PostStore` by hand (`grep` for `PostStore` and `status: 'draft'` across `api/` and the docs).

## Workflow follow-up

- Request a code review, archive the change so the spec updates merge with the code, then finish the branch.
