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

`nextCursor` is base64url (no padding) of `{"t":"2026-01-05T10:00:00.123456Z","i":"<uuid>"}`.

- `t` is read from SQL as text with all six fractional digits: `to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`. It is passed back as `::timestamptz`, which parses it exactly. A cursor built from the millisecond `publishedAt` would round 10:00:00.123456 down to .123. The next page would then return that post again, and a post at .123400 would be skipped.
- The cursor module decodes strictly. The input must be at most 200 characters of the base64url alphabet and decode to a JSON object with exactly `t` and `i`. `t` must match the pattern above and be a real date: the millisecond part read back through `Date` gives the same text, so `2026-02-30` fails. `i` must be a lowercase UUID. Anything else gets 400 naming `cursor`, before any SQL, so a bad value can't reach Postgres and become a 500 (as a bad date or uuid cast would).
- No signature. The lists hold only public data, so a hand-edited cursor only reaches another public position. AIP-158 requires page tokens to be opaque so their format isn't part of the contract, and notes that base64 hides nothing. The README calls the cursor opaque, and opacity here means "may change without notice", not secrecy. Changing the format later only breaks cursors that are in use at that moment, and clients restart from the first page.
- A cursor is a position in the shared order, not tied to one list. A cursor from `GET /posts` used on a tag's list continues that list from the same point. Nothing is leaked, so no check is added.

The cursor is an HTTP concern, so the routes encode and decode it. The store takes and returns positions (`{ publishedAt: string; id: string }`), not tokens.

### 5. Query parameters

```ts
Type.Object({
  limit: Type.Optional(Type.String({ pattern: '^[1-9][0-9]{0,2}$' })),
  cursor: Type.Optional(Type.String({ minLength: 1, maxLength: 200, pattern: '^[A-Za-z0-9_-]+$' })),
}, { additionalProperties: false })
```

- They are strings because `coerceTypes` is off globally. Turning coercion on for one schema would mean a second Ajv instance, and the global setting exists to stop `123` silently becoming `"123"` in bodies. The route converts `limit` with `Number()` and rejects values over 100 itself with 400 `errors: [{ field: 'limit', ... }]`, through the same `sendRejectedProblem` the tag route uses.
- A repeated parameter arrives as an array, fails `type: string`, and gets 400 naming it. An unknown parameter fails `additionalProperties` and gets 400 naming it. Both follow ADR-001's strict input rule. Stripe also rejects unknown parameters. GitHub and AIP-158 lower an oversized page size silently, but here a client asking for 500 is a bug worth surfacing. The cost: a tracking parameter such as `utm_source` gets 400. Only the web server calls these routes, and it builds its own URLs.
- Default 20, maximum 100. Stripe uses a default of 10 and a maximum of 100, GitHub 30 and 100, AIP-158's example 50 and 1000. A blog index shows 10 to 20 posts, and summaries without bodies are small, so 100 per page is cheap.

### 6. 404 on a tag's list: first page only

Without `cursor`, an empty result is 404 as today, so a draft-only tag and an unknown tag still look the same. With `cursor`, an empty result is 200 with `items: []`. That only happens when the posts after the cursor were unpublished between requests, and it reveals nothing the earlier page didn't. Repeating the existence check on every page would cost an extra query and gain nothing.

### 7. One post by slug

`getPublishedPost(slug)` returns undefined without a query for a value that can't be a slug, as `listPublishedPostsWithTag` does today. Postgres would reject a NUL (22021), which would become a 500. Post and tags come from one statement (the existing `json_agg` column), so the reader sees one snapshot.

### 8. No index change

The existing partial index already filters on `status` and orders by `published_at`. Ties on `published_at` almost never happen, and Postgres sorts the few tied rows by `id` after the index scan. With hundreds of posts the planner will read the whole table anyway. Replacing the index would need a migration, and a test that it is used would be fragile. If the post count reaches the thousands, look at `EXPLAIN` first.

## Risks / Trade-offs

- [The path move touches about 15 test files] → Most go through `api/src/testing/post-helpers.ts`. The move is one task, ends with a grep showing no owner request left on `/posts`, and the full suite must pass before the public routes are added.
- [Spec churn: 19 MODIFIED requirements are path-only] → They were generated from the main specs by fixed text replacements and checked line by line; only paths differ.
- [Unknown query parameters get 400] → Fine while only our web server calls the API. If a public client ever needs tolerance, relaxing the rule is backwards compatible, while tightening it later would not be.
- [A timestamp precision bug would skip or repeat posts at page edges] → A test publishes posts 1 µs apart and walks them with `limit=1`. It fails if the cursor carries milliseconds.
- [The cursor is readable] → It holds only a public post's publication time and id. The id is not shown anywhere else, but it grants nothing: every owner route will need auth.

## Migration Plan

Nothing calls the API yet, so there is nothing to migrate. Rollback is a revert of the change's commits. No schema change.
