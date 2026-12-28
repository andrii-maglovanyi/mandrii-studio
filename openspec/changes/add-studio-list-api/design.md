# Design

## Context

See proposal.md for why. The current state that shapes the approach:

- `GET /studio/posts` (`api/src/posts/studio-routes.ts`) calls `PostStore.list()`, which selects every column of every post ordered by `created_at, id`, and returns `{ items }` with no query parameters.
- The public lists already page with keysets: `readPublishedPage` in `postgres-store.ts` orders by `(published_at DESC, id DESC)`, reads `limit + 1` rows, and the routes turn the last item's position into a cursor (`cursor.ts`, `{ s, t, i }` in base64url, with `t` read as text with microseconds). `PageQuery` in `schemas.ts` checks `limit` and `cursor`, and `problem.ts` maps their pattern failures to readable messages.
- Ajv runs with `coerceTypes: false` and `removeAdditional: false`, so query values are strings and unknown parameters are rejected (ADR-001).
- `created_at`, `updated_at` and `published_at` are `timestamptz` written with `now()` or `statement_timestamp()`, so they have microseconds. `published_at` is null for a post never published and is kept when a post is unpublished.
- The only index on `posts` besides the primary key and the unique slug is the partial `posts_public_list_idx` on published posts. `post_tags` has an index on `tag_id`.
- The generated web client (`web/src/api/gen/`) contains the studio operations too, and `web/src/api/gen.test.ts` fails when it differs from a fresh generation, so it is regenerated in this change.
- This change has no UI, so Impeccable's `shape` and the detector don't apply. They come with the studio app change.

## Goals / Non-Goals

**Goals:**
- One paging scheme across the public and studio lists: the same `limit`, `cursor` and `nextCursor`, the same error messages, the same cursor module.
- Exact paging for every sort, including ties and posts with no `publishedAt`.

**Non-Goals:**
- Changing the public lists' behaviour or their cursor format.
- Signed cursors (see §4).

## Decisions

### 1. Query parameters: `status`, `tag`, `sort`, `order`, `limit`, `cursor`

```text
GET /studio/posts?status=draft&tag=go&sort=publishedAt&order=asc&limit=20&cursor=...
```

- `sort` and `order` as two enums, named like WordPress's `orderby`/`order` ([List Posts](https://developer.wordpress.org/rest-api/reference/posts/#list-posts)) and GitHub's `sort`/`direction` ([List repositories](https://docs.github.com/en/rest/repos/repos#list-repositories-for-the-authenticated-user)). The values are the response's own field names, so a client sorts by the field it shows. Alternative: one `sort=-updatedAt` parameter (JSON:API style). It is shorter, but the minus sign is easy to miss in a URL and the error has to explain two things in one value.
- The defaults (`updatedAt`, `desc`) put the post edited last on top, which is what the owner usually comes back for. Ghost's admin list does the same for drafts. WordPress defaults to date, newest first, which is our `publishedAt`.
- `status` is the stored status, so an unpublished post counts as a draft (posts spec). `tag` is a tag slug, as in `GET /tags/{slug}/posts`, checked against the slug pattern.
- All are optional, in one TypeBox object with `additionalProperties: false`, reusing the `limit` and `cursor` schemas of `PageQuery`. `status`, `sort` and `order` use `Type.Enum([...])`, as `PostResponse.status` already does: it compiles to one `enum` keyword, so Ajv reports one error with `params.allowedValues`. (`Type.Union` of literals would compile to `anyOf` of `const`, and with `allErrors` the first error kept per field would be "must be equal to constant".) `tag` is a string with the slug pattern and `maxLength: 100`, like `Slug`, which also keeps the cursor under its 400-character bound by construction.
- Readable messages: `problem.ts` gets one keyword branch, `enum` → "must be one of: draft, published" built from `allowedValues`, so no field list grows. `tag` joins `patternMessages` with the slug message, and joins the set `problem.ts` calls `pagingParameters` today (renamed `queryParameters`), whose members get their readable message for any keyword. Without that, a 101-character tag would get Ajv's `maxLength` text and `tag=go&tag=rust` its `type` text. A repeated `status`, `sort` or `order` arrives as an array and fails `enum`, so the enum branch covers it.
- Defaults live in code constants in the route, not as schema `default`s. Fastify's Ajv keeps `useDefaults: true`, so a schema default would fill `request.query`, and a `default` on the shared `limit` would change the public lists' contract and regenerated client. The OpenAPI description of each parameter names its default. The studio querystring copies the `limit` and `cursor` definitions with its own descriptions (`{ ...PageQuery.properties.limit, description }` style) instead of changing the shared `PageQuery` objects, so the public lists' contract doesn't change.
- No title search, counts or bulk actions (proposal, Out of scope).

### 2. List items: the post without `body`

The item schema shares its fields with `PostResponse`, built the way `publishedPostFields` already is (`schemas.ts`): one `ownerPostFields` object, then `StudioPostSummaryResponse = Type.Object(ownerPostFields)` and `PostResponse = Type.Object({ ...ownerPostFields, body })`. Not `Type.Omit`: `api/src/openapi/components.ts` names schemas by object identity, and a copied `tags` item would lose its `$ref` to `Tag`. The page is `{ items, nextCursor }` like `PostPage`. In the contract they are named `StudioPostSummary` and `StudioPostPage` (`PostSummary` and `PostPage` are the public shapes, and `web/src/api/posts.ts` imports `PostPage`); `PostList` goes away with `PostListResponse`, so the api-contract spec's component list changes (its delta in this change). The store's query doesn't select `body`, so up to 100 000 characters per post never leave the database. The studio opens a post with `GET /studio/posts/{id}` when the owner edits it. As elsewhere, the response schema decides what leaves the server.

### 3. Keyset paging on `(sort column, id)`, nulls last

The store gets one method, `listStudioPosts(query)`, replacing `list()`. It builds:

```sql
SELECT id, title, slug, status, published_at, created_at, updated_at, tags, <sort column as text>
FROM posts
WHERE [status = $status] AND [id IN (posts with tag $tag)] AND [after the cursor]
ORDER BY <col> <dir>, id <dir>            -- updatedAt, createdAt
ORDER BY published_at IS NULL, published_at <dir>, id <dir>   -- publishedAt
LIMIT $limit + 1
```

- The extra row only tells whether a next page exists, as in the public lists.
- `id` breaks ties in the same direction as the sort, so every post has one place in the order and a row comparison `(col, id) < ($t, $i)` (or `>` for `asc`) finds the next page.
- `published_at` is null for posts never published. Postgres sorts nulls first in `DESC` and last in `ASC` by default; sorting by `published_at IS NULL` first puts them last in both directions, which is what an owner expects ("never published" isn't newer or older than any date). The cursor condition then has two cases:
  - the last item has a date: `published_at IS NULL OR (published_at, id) <cmp> ($t, $i)`, so the undated posts still follow;
  - the last item has none: `published_at IS NULL AND id <cmp> $i`.
- The sort value goes into the cursor as text with all six fractional digits (`to_char(... 'US')`), the same reason as the public lists: a millisecond value would skip posts at page edges.
- Keyset, not offset, for the same reasons as the public lists. In the studio it matters more: editing a post moves it to the top of the default order, and with offsets every later page would shift by one.
- The tag filter is the same `id IN (SELECT post_id FROM post_tags JOIN tags ...)` subquery `readPublishedPage` uses. The two queries share a builder where that keeps them simpler, but the public query's SQL and order don't change.

Alternative: separate store methods per sort. Three near-copies of one query; one builder with the sort column and direction chosen from a fixed map is shorter and keeps user input out of the SQL text (only the map's keys are accepted, never a column name from the request).

### 4. Cursor: the same format, scoped to the whole query

The cursor stays base64url of `{ s, t, i }`:

- `s` is the list plus every option that shapes it: `studio:<status>:<tag>:<sort>:<order>`, with empty fields for absent filters and the defaults filled in. So `GET /studio/posts` and `GET /studio/posts?sort=updatedAt&order=desc` are the same list and share cursors, while a cursor from `?status=draft` sent without the filter gets 400. AIP-158 requires the other list arguments to match the call that issued the token. Public scopes (`posts`, `tag:<slug>`) can't equal a studio scope, so cursors don't cross between the public and studio lists.
- `t` is the sort value of the last item, or `null` when sorting by `publishedAt` and the last item was never published. The decoder accepts `null` only for a studio scope with `publishedAt`; every other scope still requires a timestamp, so the public lists' decoding is unchanged.
- `i` is the last item's id, as before.
- The longest scope (a 100-character tag) keeps the cursor well under the 400-character limit already in `PageQuery`.
- Still no signature. A hand-edited cursor reaches another position in a list the owner can already read in full. These routes will be behind the login, like every `/studio` route.

`cursor.ts` changes from "a publication time" to "a sort value": `Position` becomes `{ value: string | null; id: string }`, and the public page reader keeps requiring a non-null value. The caller says whether `null` is allowed (`decodeCursor(cursor, scope, { nullable })`); the cursor module doesn't parse the scope string to find out. This is a refactor for the public lists: the public cursor tests must pass unchanged before the studio list uses it.

### 5. Unknown tag: 200 and an empty list

The public `GET /tags/{slug}/posts` answers 404 for a tag no published post carries, because there a URL names a page that doesn't exist. In the studio, `tag` is a filter, and a filter that matches nothing is an empty result, as in WordPress and GitHub. A 404 would make the studio app treat "no posts with this tag yet" as an error. A malformed slug is still a 400, because it can't be a tag.

### 6. No index change

The studio lists every post, and a personal blog has dozens to hundreds. Postgres reads the whole table and sorts it in memory faster than it would use an index at that size, and each new index slows every write. When the count reaches the thousands, check `EXPLAIN` and add indexes on `(updated_at, id)` and `(created_at, id)` with a migration.

## Risks / Trade-offs

- [The default order changes and items lose `body`] → Nothing outside `api/` calls the route. These tests rely on the old behaviour and are rewritten for the new spec (the AGENTS.md exception for tests whose behaviour the spec changes), each named in tasks 2.1 and 2.2:
  - the "List posts" tests in `posts.test.ts`;
  - `posts.test.ts` "orders posts with the same created_at by id" (ascending ids under the old order), replaced by the "Same sort time" tests;
  - `posts.test.ts` assertions of `{ items: [keep] }` after a delete and `{ items: [] }` after a rejected NUL title, which compare the whole old response;
  - `logging.test.ts` "keep the code and constraint…", whose fake store overrides `list` to make the database fail; it overrides the new method instead.
  Other files call `GET /studio/posts` only as an example route and keep passing.
- [`store.list()` is used by tests to check storage] → They switch to `listStudioPosts` with a large enough `limit`, or to `GET /studio/posts/{id}`. No production method stays only for tests. `grep -rnE "\.list\(\)|\blist:" api/src` (outside contact code) must find nothing.
- [Sorting by `updatedAt` while editing: a post changed during a walk moves] → The spec promises exactness only for posts not changed during the walk. The studio reloads the list after a save anyway.
- [Building SQL from the sort choice] → The column and direction come from a fixed map keyed by the validated enum values; the request's text never enters the SQL.
- [The cursor refactor could change public behaviour] → The public cursor and paging tests stay as they are and must pass after the refactor, before the studio list uses the new code.

## Migration Plan

No database migration. Deploy is the usual API release; nothing outside the repo calls the route. Rollback is a revert.
