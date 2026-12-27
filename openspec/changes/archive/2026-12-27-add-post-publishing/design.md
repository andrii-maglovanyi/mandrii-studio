# Design

## Context

See proposal.md for why. Current state on `main` (ac1495d):

- `api/src/posts/store.ts` defines the `PostStore` interface (`list`, `get`, `create`, `update`, `remove`). `postgres-store.ts` implements it with Kysely, one statement per write. `buildApp({ store })` registers the post routes with that one store.
- `postgres-store.ts` guards every id-taking method with a UUID pattern (`postId`): anything else is "not found" without a query, because Postgres would reject it with `22P02`, which becomes a 500.
- The `posts` table already has `status`, `published_at` and the check "published needs a date". `tags` and `post_tags` exist with their constraints: `tags_slug_key`, `tags_slug_format`, `tags_name_format` (1 to 50 `char_length`, so code points, with a visible character) and `tags_name_lower_key` (unique `lower(name)`). No code reads or writes them.
- `PostResponse` has no `publishedAt` or `tags`. The response schema decides which fields leave the server.
- Fastify answers a path parameter longer than 100 characters with 414 before routing (checked: a 101-character parameter gives 414, `%00` reaches the handler). `problem.ts` turns the 414 into problem+json. `sendRejectedProblem` takes a status and a detail, with no `errors` list.
- Tests run against the real `mandrii_test` database through `testStore()` and `resetDatabase()`. `posts.test.ts` has a `leakyStore()` stub that implements `PostStore` by hand, so a new method on the interface reaches it.
- Default Postgres isolation is `READ COMMITTED`: each statement sees its own snapshot, and an `UPDATE` that waits for a row lock re-checks its `WHERE` against the newest version of the row ([PostgreSQL: transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html)).

## Goals / Non-Goals

**Goals:**
- Publish, unpublish and tag posts through small routes with one rule each.
- Every multi-step write is one transaction that holds the post's row lock, and every response is read inside that transaction, so it shows one consistent state.
- Public reads can't show a draft, and the filter is in one place.

**Non-Goals:**
- Anything in the proposal's out-of-scope list.
- A separate tags module with its own store. Posts and tags share the transaction code, and splitting them now would need a second store option in `buildApp`.
- Transliteration of non-Latin names (decision 4).

## Decisions

### 1. One `PostStore`, extended

`PostStore` gains `publish(id)`, `unpublish(id)`, `setTags(id, tags)`, `listPublicTags()` and `listPublishedPostsWithTag(slug)`. `buildApp` keeps its single `store` option, so no call site of `buildApp` changes. Only the hand-written stub in `posts.test.ts` must implement the new methods.

Alternative: a `TagStore` passed as a second option. It reads more cleanly, but it changes the signature of `buildApp` and every test that builds an app, for no behaviour. The plan puts "every public query filters on `status = 'published'`, inside one repository function so no endpoint can forget it" on the repository, so both public reads sit next to a shared `published` filter in `postgres-store.ts`.

### 2. Every post write holds the post's row lock

All writes that return a post (`update`, `publish`, `unpublish`, `setTags`) run through one helper, `withLockedPost(id, work)`:

1. Reject an id that isn't a UUID as "not found" (the existing `postId` guard, now shared by the new methods).
2. Open a transaction and `SELECT ... FROM posts WHERE id = $1 FOR UPDATE`. No row means "not found".
3. Run `work` against the locked row, then read the post back with `readPost` (decision 5) inside the same transaction, and return it.

Times are written with `statement_timestamp()`, not `now()`. `now()` is when the transaction started, which is before the lock wait. A request that waited behind a later writer would otherwise write an earlier `updatedAt` than that writer, so times could move backwards (found in review, with a regression test for each route).

If Postgres stops the transaction as a deadlock (`40P01`), the helper runs it once more. Row locks alone can't deadlock here, because each transaction locks one post. Unique slugs can: two posts swapping slugs each wait for the other's slug to be decided. `work` only touches the database, so a retry is safe, and it gets the ordinary answer, a 409 for the clash ([PostgreSQL: deadlocks](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-DEADLOCKS) recommends retrying a transaction aborted this way).

The lock does three jobs. It makes "check the state, then write" safe (a second request waits, then sees the committed result). It makes the returned post and its tags one consistent state, because every writer of either holds the lock until it commits. And it serialises tag changes on one post. It costs three statements per write instead of one, on a table with one writer.

Publication is a sub-resource, `PUT /posts/{id}/publication` and `DELETE /posts/{id}/publication`. Both are idempotent, as HTTP defines PUT and DELETE ([RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html), §9.3.4 and §9.3.5), so a client can retry safely. `PUT` returns the post with 200. RFC 9110 asks for 201 when a PUT creates its target resource. Here `/publication` is not a stored resource with its own representation: the request sets the publication state of a post that already exists, and the response is that post. That is the reason for 200, and it keeps `PUT` and `PATCH` responses the same shape. `DELETE` returns 204, like every other delete.

Inside the lock:
- Publish: if `status` is `draft`, `UPDATE posts SET status = 'published', published_at = COALESCE(published_at, statement_timestamp()), updated_at = statement_timestamp()`. If it is already published, change nothing.
- Unpublish: if `status` is `published`, `UPDATE posts SET status = 'draft', updated_at = statement_timestamp()`. If it is already a draft, change nothing.

Alternatives for the routes: `POST /posts/{id}/publish` (a verb in the path, and a retry isn't safe by definition) and `PATCH` with `status` (one endpoint then carries the slug freeze, the date rule and the tag rule). Rejected for those reasons. Alternative for the locking: a conditional `UPDATE ... WHERE status = 'draft'` followed by a `SELECT` when it changes nothing. It is two statements without a lock, so a concurrent unpublish can land between them and the response would show a state the request never produced.

### 3. Slug freeze

`update` runs under the lock. If the request carries a `slug` different from the stored one and the stored `status` is `published`, it stops with `slug_frozen`, which the route turns into 409. Under the lock the check and the write can't be separated by another request. The same rule written as `UPDATE ... WHERE status = 'draft' OR slug = $new` also holds, because Postgres re-evaluates the `WHERE` after a lock wait, but then the 404 and 409 cases need a second query to tell them apart. A database trigger would work too. This rule is a product rule that may change (the plan keeps a redirect table as an option), so it stays in code.

409 is for a request that conflicts with the current state of the resource ([RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html), §15.5.10). The API already uses 409 for slug conflicts, so one more 409 keeps the vocabulary small.

### 4. Tag names, slugs and matching

Pure functions in `api/src/tags/names.ts`:
- `normalizeTagName(name)`: trim, collapse whitespace runs to one space. Length is counted in Unicode code points (`Array.from(name).length`), the way `char_length` and Ajv count.
- `tagSlug(name)`: NFKD, remove combining marks, lowercase, replace each run of characters outside `a-z0-9` with `-`, cut to 100 characters, then trim hyphens. The cut comes before the final trim, so a cut can't leave a trailing hyphen.

Errors:
- The route schema checks only the shape and generous bounds: `tags` is an array of at most 20 strings, each at most 200 characters with no NUL. A failure there names the Ajv path (`tags`, or `tags.1` for an item).
- Code checks what depends on normalising: 1 to 50 code points, a non-empty slug, and at most 5 distinct slugs. An item failure names `tags.N` (N is the position in the request), and "too many" names `tags`. This needs `sendRejectedProblem` to accept an `errors` list. The existing `Problem` type already has one.

Policy for names that aren't Latin: this change accepts only names that produce an ASCII slug. A name with no ASCII letter or digit (Cyrillic, Japanese, "???") is rejected with a message that says so. Lossy cases are accepted and pinned by tests: "Łódź" becomes `odz` and "Straße" becomes `stra-e`, because NFKD doesn't decompose `Ł` or `ß`. The backlog expects Ukrainian content, so transliteration (for example Ukrainian to Latin, which has a national standard) is recorded in `docs/backlog.md` as the follow-up, and needs its own decision.

A name finds its tag by slug. The slug rule is the stricter of the two uniqueness rules, so names that differ only in case, spacing or accents find the same tag. Trade-off: "C++" and "C#" both have the slug `c`, so they are one tag. For a one-owner blog that is acceptable, and the response shows the stored name. A stored slug apart from the name's letters would fix it, in a later migration.

### 5. Reading posts with their tags in one statement

`readPost` and the list read are single `SELECT` statements:

```sql
SELECT p.id, p.title, ..., p.published_at, p.updated_at,
       COALESCE((SELECT json_agg(json_build_object('slug', t.slug, 'name', t.name)
                                 ORDER BY lower(t.name) COLLATE "C")
                 FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
                 WHERE pt.post_id = p.id), '[]'::json) AS tags
FROM posts p
```

One statement means one snapshot, so a reader never sees new tags with an old `updatedAt`. `GET /posts` makes one query for any number of posts. The sort is by lowercase name with the `C` collation (names are unique ignoring case, so there are no ties), so it doesn't depend on the database's locale and a mixed-case list is stable. `GET /tags` uses the same ordering.

Alternatives: two queries (posts, then tags), which can disagree under `READ COMMITTED`; or a repeatable-read transaction on every read, which adds machinery to the common path.

`publishedAt` is `string | null` in the response schema, as a union of `String` and `Null`. The serializer note in `schemas.ts` about `const` unions doesn't apply. A test proves a draft serialises as `null`.

### 6. Setting tags

The route validates and normalises the names first (no transaction for a bad name, design §4) and passes `setTags(id, tags)` a list of `{ name, slug }`, already deduplicated by slug. The store then runs under the lock from decision 2:

1. Sort the distinct slugs. Every transaction then takes tag locks in the same order. Two requests inserting `[a, b]` and `[b, a]` would otherwise wait for each other's unique-index entries and one would be aborted with a deadlock (`40P01`) ([PostgreSQL: deadlocks](https://www.postgresql.org/docs/current/explicit-locking.html)).
2. `INSERT INTO tags (slug, name) VALUES ... ON CONFLICT DO NOTHING`, with the rows in slug order, then `SELECT` the tags by slug. If another transaction is creating the same tag, the insert waits for it, then does nothing, and the select finds the committed row. The conflict has no target on purpose. A tag lives under two unique indexes (`tags_slug_key` and `tags_name_lower_key`). With `ON CONFLICT (slug)` the stress test in §8 failed: two requests creating the same tag at once sometimes raised a violation of the *other* index, which `(slug)` doesn't cover. Without a target, every conflict is skipped. The price is that a name used by a tag with a different slug (a tag `foo-old` named "Foo" and a new name "foo") is skipped too and has no row in the select. The store sees the missing row, rolls the transaction back and answers 409 (`name_taken`), so nothing is created.
3. Compare the wanted tag ids with the current links. If they're equal, change nothing. Otherwise `DELETE` the links not wanted, `INSERT ... ON CONFLICT DO NOTHING` the missing ones, and `UPDATE posts SET updated_at = statement_timestamp()`.
4. Read the post back with `readPost`, inside the transaction.

### 7. Public reads

- `GET /tags`: tags joined to their published posts, grouped, with `count(*)` converted to a number (`pg` returns `bigint` as a string). The inner joins and `WHERE p.status = 'published'` drop tags with no published post.
- `GET /tags/{slug}/posts`: the same `published` filter, ordered by `published_at DESC, id DESC` (the `id` breaks ties for posts published in the same instant). The partial index `posts_public_list_idx` helps the ordering of published posts. The tag join uses `post_tags_tag_id_idx`. At this size neither matters for speed.
- An empty result is a 404 with the detail `No published posts have the tag "<slug>".` The same text covers an unknown tag and a draft-only tag, so the response doesn't reveal drafts.
- A slug that can't be a tag slug (it doesn't match `^[a-z0-9]+(-[a-z0-9]+)*$`, as with `%00` or spaces) returns the empty result without a query, like the post id guard. Postgres would reject a NUL with `22021`, which would become a 500. A parameter over 100 characters never reaches the handler: Fastify answers 414 first.

### 8. Testing concurrency and failure

Concurrency tests use open transactions and lock waits, not "send two requests and hope":

- **Slug freeze.** One test connection publishes the post in a transaction it leaves open. The test starts `PATCH` with a new slug, polls `pg_stat_activity` until that backend waits on a lock, commits the publication, and asserts 409 and the old slug. If the freeze were checked before the lock, the request would not wait and the polling would time out, failing the test.
- **Same new tag.** One connection inserts the tag `rust` in an open transaction. The test starts `PUT .../tags` with `["Rust"]`, waits for it to block, commits, and asserts 200 and one `rust` tag. Without `ON CONFLICT` the request would fail with `23505`. With a `(slug)` target the opposite-order stress test fails, which is how the target was found to be wrong.
- **Row lock.** One connection holds `FOR UPDATE` on the post. A tag request must wait. Without the lock it wouldn't.
- **Lock order.** A test-only Kysely instance with a `log` callback records each statement's parameters. The test asserts that the tag insert lists its slugs in sorted order for a request sent as `["b", "a"]`. A stress test also runs 20 pairs of opposite-order requests and expects 200 for all. The stress test is probabilistic and proves nothing on its own, so the sorted-order assertion is the real check.
- **Rollback.** A trigger on `post_tags` raises for one tag slug, so the second link fails in the real transaction. The test runs `DROP TRIGGER/FUNCTION IF EXISTS` before creating them, and again in `afterEach`. It goes red first by running the store without a transaction.

The same `log` hook proves that `GET /posts` makes one query for any number of posts. It is test-only: the helper builds its own `Kysely` over the test URL, and production code doesn't change.

## Risks / Trade-offs

- **Punctuation-only differences make one tag, and non-Latin names are rejected** → Decision 4. Shown in the response, recorded in the backlog.
- **A row lock on `posts` serialises writes to one post** → That is the intent. It's one row, held for one short transaction, well inside the 5 s statement timeout. A long-held lock only delays that post's writes.
- **Writes take three statements** → One extra statement for the lock and one for the read-back, in return for a state a client can trust.
- **Drafts are readable on the owner routes without a login** → The same as today. Nothing is deployed before login (7 Mar).
- **`PostStore` grows to ten methods** → It still has one reason to exist (everything about posts and their tags). If the contact form or page views join it, split then.
- **Unused tags stay in the table** → They are invisible to the public routes. A cleanup is a later job.
- **The `tags` main spec's Purpose will be stale after archive**: it says the tag API comes in a later change. Archive doesn't edit a Purpose from a delta, so it is edited by hand at the archive step, and only when you ask for it (it is under `openspec/specs/`).
