# Proposal

## Why

The site can't show a post yet: every `/posts` route is an owner route that also returns drafts, and the only public reads are tags and the posts of one tag, which return every row in one response. The OpenAPI contract (26 Jan) should describe the API the web site will call, so the public reads come first, with paging from the start: adding paging to a list later breaks its clients ([AIP-158](https://google.aip.dev/158)).

## What Changes

- **BREAKING** The owner's post routes move under `/studio`: `GET /studio/posts`, `POST /studio/posts`, `GET`/`PATCH`/`DELETE /studio/posts/{id}`, `PUT`/`DELETE /studio/posts/{id}/publication` and `PUT /studio/posts/{id}/tags`. `Location` points to `/studio/posts/{id}`. Their behaviour is unchanged. Nothing calls the API yet.
- New `GET /posts`: published posts, newest first, in pages. Each item is the summary `GET /tags/{slug}/posts` already returns (`slug`, `title`, `publishedAt`, `tags`), with no body and no ids.
- New `GET /posts/{slug}`: one published post with its body. A draft, an unknown slug and a malformed slug get the same 404.
- **BREAKING** `GET /tags/{slug}/posts` is paged the same way, and its response gains `nextCursor`.
- Paging for both lists: optional `limit` (1 to 100, default 20) and `cursor` (an opaque token from the previous page's `nextCursor`, which is `null` on the last page, valid only on the list that issued it). A bad `limit`, a bad or foreign `cursor`, a repeated parameter or an unknown query parameter gets 400 problem+json naming the field.

## Capabilities

### New Capabilities
- `public-posts`: what any visitor can read of published posts: the list in pages, one post by slug, and the paging rules the public post lists share.

### Modified Capabilities
- `posts`: the owner routes' paths move under `/studio`; behaviour unchanged.
- `post-publishing`: paths move under `/studio`.
- `post-tags`: `PUT /posts/{id}/tags` moves to `/studio/posts/{id}/tags`.
- `tag-browsing`: `GET /tags/{slug}/posts` is paged and gains `nextCursor`; 404 applies to the first page only.
- `api-errors`: example requests in scenarios use `POST /studio/posts` and `GET /studio/posts/{id}`, because `POST /posts` no longer exists. Rules unchanged.
- `api-logging`: same example path updates. Rules unchanged.

## Out of scope

- Authentication. The `/studio` prefix makes it one hook later (7 Mar), but every route stays open until then.
- The OpenAPI document (26 Jan), the web UI (28 Jan) and the studio editor (30 Jan).
- An excerpt in list items, either cut from the body or written by the owner. Adding a field later doesn't break clients; decide with the web post list design.
- Paging or summaries for the owner list `GET /studio/posts` (with the studio list, per the backlog).
- Total counts, previous-page cursors, filtering and sort options.
- Caching headers (`ETag`, `Cache-Control`).
- Bilingual posts.
- A new index or migration (see design.md).

## Impact

- Code: `api/src/posts/` (routes split into owner and public plugins, new store methods, a cursor module, new schemas), `api/src/app.ts` (register both), and tests that call owner paths (13 files, most through `api/src/testing/post-helpers.ts`).
- Docs: `api/README.md` (endpoint table, the post-fields note, the curl walkthrough, and a paging section); `docs/backlog.md` entries that name owner paths; the backlog item for this work is removed when it ships.
- Specs: one new capability and six modified ones, as listed above.
- No new dependency, no migration.
