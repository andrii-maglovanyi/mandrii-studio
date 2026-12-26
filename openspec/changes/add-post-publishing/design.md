# Design

## Context

See proposal.md for why. Current state on `main` (ac1495d):

- `api/src/posts/store.ts` defines the `PostStore` interface (`list`, `get`, `create`, `update`, `remove`). `postgres-store.ts` implements it with Kysely, one statement per write. `buildApp({ store })` registers the post routes with that one store.
- The `posts` table already has `status`, `published_at` and the check "published needs a date". `tags` and `post_tags` exist with their constraints (slug and name unique, name unique regardless of case, composite key, cascade deletes). No code reads or writes them.
- `PostResponse` has no `publishedAt` or `tags`. The response schema is what decides which fields leave the server.
- Tests run against the real `mandrii_test` database through `testStore()` and `resetDatabase()`. `posts.test.ts` also has a `leakyStore()` stub that implements `PostStore` by hand, so any new method on the interface reaches it.
- The pool uses `statement_timeout` 5 s and a pool size that allows concurrent requests.

## Goals / Non-Goals

**Goals:**
- Publish, unpublish and tag posts through small routes with one rule each.
- Every multi-step write is one transaction, and every rule that must not race is enforced by the database or inside one statement.
- Public reads can't show a draft, and the filter is in one place.

**Non-Goals:**
- Anything in the proposal's out-of-scope list.
- A separate tags module with its own store. Posts and tags share the transaction code, and splitting them now would need a second store option in `buildApp`.

## Decisions

### 1. One `PostStore`, extended

`PostStore` gains `publish(id)`, `unpublish(id)`, `setTags(id, names)`, `listPublicTags()` and `listPublishedPostsWithTag(slug)`. `buildApp` keeps its single `store` option, so no call site of `buildApp` changes. Only the hand-written stub in `posts.test.ts` must implement the new methods.

Alternative: a `TagStore` passed as a second option. It reads more cleanly, but it changes the signature of `buildApp` and every test that builds an app, for no behaviour. The plan puts "every public query filters on `status = 'published'`, inside one repository function so no endpoint can forget it" on the repository, so both public reads sit next to a shared `published` filter in `postgres-store.ts`.

### 2. Publication is a sub-resource

`PUT /posts/{id}/publication` and `DELETE /posts/{id}/publication` model "the publication of this post" as a thing that exists or not. Both are idempotent, which matches HTTP's definition of PUT and DELETE ([RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html), §9.3.4 and §9.3.5) and lets a client retry safely. `PUT` returns the post (the client wants the new `publishedAt`), and `DELETE` returns 204 like every other delete.

Alternatives: `POST /posts/{id}/publish` (a verb in the path, and a retry isn't safe by definition), or `PATCH` with `status` (one endpoint then carries the slug freeze, the date rule and the tag rule). Rejected for those reasons.

The statements:

- Publish: `UPDATE posts SET status = 'published', published_at = COALESCE(published_at, now()), updated_at = now() WHERE id = $1 AND status = 'draft' RETURNING ...`. When it updates nothing, a `SELECT` tells "already published, return it" from "no such post". The `WHERE status = 'draft'` is what makes a second call a no-op without a read-then-write race.
- Unpublish: `UPDATE posts SET status = 'draft', updated_at = now() WHERE id = $1 AND status = 'published'`. Zero rows then means "already a draft" or "no such post", and one `SELECT` tells them apart.

`now()` is the transaction start time in Postgres, which for a single statement is the request time.

### 3. Slug freeze in the same `UPDATE`

When a `PATCH` carries a `slug`, the statement adds `AND (status = 'draft' OR slug = $newSlug)`. Zero rows then means "no such post" or "published with a different slug", and one `SELECT` decides between 404 and 409. A check in the handler before the update would let a publish slip in between the check and the write. A check in the database (a trigger) would also work, but this rule is a product rule that can change (the plan keeps a redirect table as an option), so it stays in code.

409 is for a request that conflicts with the current state of the resource ([RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html), §15.5.10). A 422 would also fit, but this API uses 400 for bad input and 409 for slug conflicts already, so one more 409 keeps the vocabulary small.

### 4. Tag names, slugs and matching

A pure function `normalizeTagName(name)` trims and collapses whitespace, and `tagSlug(name)` derives the slug: Unicode NFKD, remove combining marks, lowercase, replace each run of characters outside `a-z0-9` with `-`, trim hyphens, cut to 100 characters. An empty slug or a name outside 1 to 50 characters is a 400. These are pure functions with their own unit tests, and the route schema uses `maxLength` and a NUL pattern like the post fields do.

A name finds its tag by slug, not by name. The database holds two uniqueness rules (slug, and name regardless of case). Matching by slug means a name can't hit one rule while missing the other, because the slug rule is the stricter one: names that differ only in case, spacing or accents always share a slug.

Trade-off: names that differ only in punctuation, such as "C++" and "C#", both have the slug `c` and so are the same tag. That is acceptable for a one-owner blog, and the owner sees the stored name in the response. If it ever matters, the fix is a migration that stores a slug separately from the name's letters, which is a later change.

### 5. Setting tags in one transaction

`setTags(id, names)` runs in one Kysely transaction:

1. `SELECT id FROM posts WHERE id = $1 FOR UPDATE`. No row means 404, and nothing else has run. The row lock makes two requests on the same post wait for each other, so the final tags are one list, never a mix.
2. Normalise and deduplicate the names by slug (done before the transaction, so a bad name never opens one), then reject more than 5.
3. `INSERT INTO tags (slug, name) VALUES ... ON CONFLICT DO NOTHING`, then `SELECT` the tags by slug. Two requests creating the same tag at once can't fail on the unique constraint, because the loser inserts nothing and reads the winner's row. A tag whose name collides without its slug colliding would leave a missing row at this point. That can't happen for the reasons in decision 4, and if it ever did it surfaces as a 500, not as wrong data.
4. Compare with the current links. If the sets are equal, return the post as it is. Otherwise `DELETE FROM post_tags WHERE post_id = $1 AND tag_id <> ALL($ids)`, `INSERT ... ON CONFLICT DO NOTHING` for the new links, and `UPDATE posts SET updated_at = now()`.

Alternatives for step 1: no lock (two PUTs on one post could interleave a delete and an insert and leave a union of both lists), or a serializable transaction with retries (more code for a case that a row lock solves).

### 6. Reading tags with posts

Every route that returns a post loads its tags in one extra query: `SELECT pt.post_id, t.slug, t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = ANY($ids) ORDER BY t.name`. The list route then makes two queries for any number of posts, not one per post. `create` returns `tags: []` without a query.

`publishedAt` is `string | null` in the response schema, as a union of `String` and `Null`. The serializer note in `schemas.ts` about `const` unions doesn't apply here. A test proves a draft serialises as `null`.

### 7. Public reads

- `GET /tags`: `SELECT t.slug, t.name, count(*) AS post_count FROM tags t JOIN post_tags pt ... JOIN posts p ... WHERE p.status = 'published' GROUP BY t.id ORDER BY t.name`. The inner joins and the `WHERE` drop tags with no published post, and `count(*)` is converted to a number (`pg` returns `bigint` as a string).
- `GET /tags/{slug}/posts`: the same `published` filter, ordered by `published_at DESC, id DESC`. The `id` breaks ties for posts published in the same instant. The existing partial index `posts_public_list_idx` serves the ordering.
- An empty result is a 404 with the detail `No published posts have the tag "<slug>".` It says the same thing for an unknown tag and a draft-only tag, so the response doesn't reveal drafts (the same reason the plan gives for draft slugs).

The route parameter is any string, as post ids are, and an invalid slug simply finds nothing.

### 8. Testing the rollback with a real failure

The rollback scenario needs a failure after the first tag was inserted. The test creates a trigger function on `post_tags` that raises an exception when the new link's tag has a given slug, then calls `PUT /posts/{id}/tags` with two new names. This is a real failure inside the real transaction, with no mock. The test drops the trigger and function in `afterEach`, because `resetDatabase()` only truncates tables. The test goes red first by running the store without a transaction (tags remain), and green once the transaction is in.

## Risks / Trade-offs

- **Punctuation-only differences make one tag** → Documented in decision 4 and shown in the response. A later migration can store slug and name apart.
- **A row lock on `posts` serialises tag changes for one post** → That is the intent. It's one row, held for one short transaction, well inside the 5 s statement timeout.
- **Drafts are readable on the owner routes without a login** → The same as today. Nothing is deployed before login (7 Mar). The backlog already ties production exposure to later changes.
- **`PostStore` grows to ten methods** → It still has one reason to exist (everything about posts and their tags). If the contact form or page views join it, split then.
- **Unused tags stay in the table** → They are invisible to the public routes. A cleanup is a later job.
