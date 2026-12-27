# Design

## Context

See proposal.md for why. The current state that shapes the approach:

- All post and tag routes live in one Fastify plugin, `api/src/posts/routes.ts`, behind the `PostStore` interface (`store.ts`), implemented in `postgres-store.ts`. `GET /tags/{slug}/posts` already returns `PublishedPostSummary` items, newest `published_at` first with `id` as the tie-breaker, with no limit.
- Ajv runs with `coerceTypes: false` and `removeAdditional: false` (`app.ts`), so a querystring value is always a string, and unknown fields are rejected, not dropped.
- Fastify's default `maxParamLength` is 100, which is also the longest slug. A longer path parameter already gets 414 problem+json (api-errors spec).
- `published_at` is a `timestamptz` written with `statement_timestamp()`, so it has microsecond precision. A JavaScript `Date`, and so the API's `publishedAt`, keeps milliseconds.
- Migration 0001 created `posts_public_list_idx` on `(published_at DESC) WHERE status = 'published'`.
- Ids are UUIDv7. A lowercase UUID also matches the slug pattern `^[a-z0-9]+(?:-[a-z0-9]+)*$`.

## Goals / Non-Goals

**Goals:**
- Public and owner routes in separate plugins, so the 7 Mar login can protect the owner plugin with one hook.
- One paging scheme for both public lists, correct at page edges.

**Non-Goals:**
- Changing the owner routes' behaviour: they move, nothing else.
- Signed or encrypted cursors.

## Decisions

### 1. Owner routes under `/studio`; the public gets `/posts`

`GET /posts/{x}` can't mean both "post by id" and "post by slug": a UUID is a valid slug, and Fastify won't register two `GET /posts/:param` routes. The owner routes move to `/studio/posts...`, and `/posts` and `/posts/{slug}` become public.

- This follows how a blog engine with both audiences splits its API. Ghost serves public, read-only data from the [Content API](https://docs.ghost.org/content-api/) at `/ghost/api/content/` and owner operations from the [Admin API](https://docs.ghost.org/admin-api/) at `/ghost/api/admin/`. GitHub does the same with `/user/repos` (the signed-in user's view) and `/users/{username}/repos` (the public view).
- Fastify hooks are scoped to the plugin that registers them ([Encapsulation](https://fastify.dev/docs/latest/Reference/Encapsulation/)). The owner plugin is registered with `{ prefix: '/studio' }`, so one `onRequest` hook inside it will cover every owner route, and a route added there later can't be left out by mistake.
- `studio` matches the product's name for the owner side (the studio editor, the studio list).

Alternatives: keep the owner routes and add `/posts/by-slug/{slug}` (Ghost's `/posts/slug/{slug}/` shape). That works, but owner and public routes would share `/posts`, so auth would need a per-route list. A prefix named `/admin` or `/owner` would work the same way; `/studio` reads better next to the product.

Files: `routes.ts` splits into `studio-routes.ts` (the owner routes, unchanged apart from the `Location` header) and `public-routes.ts` (`GET /posts`, `GET /posts/:slug`, `GET /tags`, `GET /tags/:slug/posts`). `app.ts` registers both.

### 2. Public representations

- List item: the existing `PublishedPostSummary` (`slug`, `title`, `publishedAt`, `tags`). Its item schema is shared by both lists.
- One post: the summary plus `body`. No `id`, `status`, `createdAt` or `updatedAt`. Adding a field later is backwards compatible, while removing one is not, so the public shape starts small.
- As today, the response schemas decide what leaves the server: a field missing from the schema is dropped by the serializer.

No excerpt (proposal, Out of scope). Cutting one from the body would include Markdown syntax unless we add a Markdown parser. An owner-written excerpt (Ghost has both `excerpt` and `custom_excerpt`, [Posts](https://docs.ghost.org/content-api/posts)) needs a migration and a studio field, and nothing needs it yet.

### 3. Keyset paging on `(published_at, id)`

The query is `WHERE status = 'published' AND (published_at, id) < ($t::timestamptz, $id::uuid) ORDER BY published_at DESC, id DESC LIMIT $limit + 1`, without the row comparison on the first page. The extra row is never returned. It only tells the store whether a next page exists, so a full last page gets `nextCursor: null` with no extra request and no count query.

- Keyset over offset: with `OFFSET`, a post published while a reader pages shifts every later page by one, so the reader sees an item twice. A position (`published_at`, `id`) stays put. Stripe ([Pagination](https://docs.stripe.com/api/pagination)) and Slack ([Pagination](https://docs.slack.dev/apis/web-api/pagination)) use cursors. Ghost uses `page`/`limit` offsets, which is simpler but has this problem.
- No total count. It costs a second query, and AIP-158 makes it optional.
- The position is the last item's values, not its id alone (Stripe's `starting_after` is an object id). If that post is unpublished before the next request, a value position still works, while an id would point at a row that no longer qualifies.

### 4. Cursor format

`nextCursor` is base64url (no padding) of `{"s":"posts","t":"2026-01-05T10:00:00.123456Z","i":"<uuid>"}`.

- `s` is the list the cursor belongs to: `posts`, or `tag:<slug>` for a tag's list. A route accepts only its own scope, so reusing a cursor on the wrong list gets 400 instead of a valid-looking but incomplete page. AIP-158 requires the other list arguments to match the call that issued the token, and a scope keeps that true if filters are added later.
- `t` is read from SQL as text with all six fractional digits: `to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`. It is passed back as `::timestamptz`, which parses it exactly. A cursor built from the millisecond `publishedAt` would cut 10:00:00.123456 to .123. The next page asks for posts before .123, so a post at .1234, which should come next, would be skipped.
- The cursor module decodes strictly, given the scope the route expects. The input must be at most 400 characters of the base64url alphabet and decode to a JSON object with exactly `s`, `t` and `i`. `s` must equal the expected scope. `t` must match `^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z$`, so years run from 0001 to 9999. Postgres rejects year 0000, which JavaScript's `Date` accepts. It must also be a real date: the millisecond part read back through `Date` gives the same text, so `2026-02-30` fails and `2028-02-29` passes. `i` must be a lowercase UUID. Anything else gets 400 naming `cursor`, before any SQL, so a bad value can't reach Postgres and become a 500 (as a bad date or uuid cast would).
- No signature. The lists hold only public data, so a hand-edited cursor only reaches another public position. Signing would need a secret in the configuration, and storing cursors server-side would need a table. Neither buys anything here.
- A deliberate deviation from AIP-158: it requires page tokens that users can't parse, and notes that base64 alone doesn't achieve that. This cursor is readable JSON. The README documents it as opaque, meaning its format may change without notice. That is the part of opacity this API needs. A format change only breaks cursors in use at that moment, and those clients restart from the first page.
- The `i` is the post's UUIDv7, which no other public response shows. It encodes when the post was created, so a reader could tell how long a post was a draft. That grants no access, because every owner route will need auth, and it isn't worth a different tie-breaker. The tag list already breaks ties by `id`, and an existing test pins that order.

The cursor is an HTTP concern, so the routes encode and decode it. The store takes and returns positions (`{ publishedAt: string; id: string }`), not tokens.

### 5. Query parameters

```ts
Type.Object({
  limit: Type.Optional(Type.String({ pattern: '^(?:[1-9][0-9]?|100)$' })),
  cursor: Type.Optional(Type.String({ maxLength: 400, pattern: '^[A-Za-z0-9_-]+$' })), // `+` already rules out ''
}, { additionalProperties: false })
```

- They are strings because `coerceTypes` is off globally. Turning coercion on for one schema would mean a second Ajv instance, and the global setting exists to stop `123` silently becoming `"123"` in bodies. The pattern alone bounds `limit` to 1 to 100 with no leading zero, so there is one validation path, and the route only converts it with `Number()`.
- `problem.ts` maps a failed `pattern` to a readable message by field name (`patternMessages`). `limit` gets "must be a whole number from 1 to 100" and `cursor` "must be a cursor returned as nextCursor", so clients never see the raw regex. The same text, and the same `detail` ("The querystring is invalid."), is used when the cursor is over 400 characters, decodes badly or has the wrong scope, and when either parameter is sent twice.
- A repeated parameter arrives as an array, fails `type: string`, and gets 400 naming it. An unknown parameter fails `additionalProperties` and gets 400 naming it. Both follow ADR-001's strict input rule. Stripe also rejects unknown parameters. GitHub and AIP-158 lower an oversized page size silently, but here a client asking for 500 is a bug worth surfacing. The cost: a tracking parameter such as `utm_source` gets 400. Only the web server calls these routes, and it builds its own URLs.
- Default 20, maximum 100. Stripe uses a default of 10 and a maximum of 100, GitHub 30 and 100, AIP-158's example 50 and 1000. A blog index shows 10 to 20 posts, and summaries without bodies are small, so 100 per page is cheap.

### 6. A tag's list: order of checks, and 404 on the first page only

A request to `GET /tags/{slug}/posts` is checked in this order:

1. The querystring schema: a bad `limit`, a cursor with characters outside base64url, a repeated or unknown parameter get 400.
2. The slug: a malformed slug gets 404 on every page, the same as an unknown tag. Otherwise `/tags/%00/posts?cursor=...` would reach the "with cursor" rule below and get 200.
3. The cursor: one that doesn't decode, or whose scope isn't `tag:<this slug>`, gets 400.
4. The query. Without `cursor`, an empty result is 404 as today, so a draft-only tag and an unknown tag still look the same. With `cursor`, an empty result is 200 with `items: []`. That only happens when the posts after the cursor were unpublished between requests, and it reveals nothing the earlier page didn't. Checking that the tag exists on every page would cost an extra query and gain nothing.

### 7. One post by slug

`getPublishedPost(slug)` returns undefined without a query for a value that can't be a slug, as `listPublishedPostsWithTag` does today. Postgres would reject a NUL (22021), which would become a 500. Post and tags come from one statement (the existing `json_agg` column), so the reader sees one snapshot.

### 8. No index change

The existing partial index already filters on `status` and orders by `published_at`. Ties on `published_at` almost never happen, and Postgres sorts the few tied rows by `id` after the index scan. With hundreds of posts the planner will read the whole table anyway. Replacing the index would need a migration, and a test that it is used would be fragile. If the post count reaches the thousands, look at `EXPLAIN` first.

## Risks / Trade-offs

- [The path move touches about 13 test files] → Most calls go through `api/src/testing/post-helpers.ts`. Task 1.1 lists the call sites that move and the ones that stay on public paths. It starts with a route-table test: the owner routes exist only under `/studio`, and `POST /posts`, `PATCH /posts/{id}` and the other old owner routes don't exist. The full suite must pass before the public routes are added.
- [Spec churn: 19 MODIFIED requirements are path-only] → They were generated from the main specs by fixed text replacements and checked line by line; only paths differ.
- [Unknown query parameters get 400] → Fine while only our web server calls the API. If a public client ever needs tolerance, relaxing the rule is backwards compatible, while tightening it later would not be.
- [A timestamp precision bug would skip posts at page edges] → A test publishes posts at .123456 and .123457, inside one millisecond, and walks them with `limit=1`. It fails if the cursor carries milliseconds.
- [The cursor is readable] → It holds the list's scope, a published post's publication time and its UUIDv7, which reveals when the post was created. None of it grants access (decision 4).
- [Keyset paging misses changes during a walk] → A post published after a reader passed its position doesn't appear on later pages. That is normal for cursor paging, and the spec promises only that posts staying published throughout appear exactly once.

## Migration Plan

Nothing calls the API yet, so there is nothing to migrate. Rollback is a revert of the change's commits. No schema change.
