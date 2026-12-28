# Proposal

## Why

The studio's first screen will be the list of all posts, and the owner needs to find a post in it quickly: drafts in progress, posts with a tag, the one edited last. Today `GET /studio/posts` returns every post with its full body in one response, oldest first, with no way to filter or sort, so a list of a few dozen posts would already download megabytes of text it doesn't show. The list gets paging, filters and sorting before the studio app is built on it, because adding paging to a list later breaks its clients ([AIP-158](https://google.aip.dev/158)).

## What Changes

- **BREAKING** `GET /studio/posts` returns pages: `{ items, nextCursor }`, with `limit` (1 to 100, default 20) and `cursor`, the same paging rules as the public lists. Nothing outside the tests calls it yet.
- **BREAKING** Each item is a summary: every post field except `body` (`id`, `title`, `slug`, `status`, `publishedAt`, `tags`, `createdAt`, `updatedAt`). `GET /studio/posts/{id}` still returns the whole post.
- **BREAKING** The default order changes from oldest created first to last updated first.
- New filters: `status` (`draft` or `published`) and `tag` (a tag slug). Both can be combined. A tag no post carries gives an empty list.
- New sorting: `sort` is `updatedAt` (default), `createdAt` or `publishedAt`; `order` is `desc` (default) or `asc`. Sorted by `publishedAt`, posts that were never published come after the dated ones in both directions.
- A cursor works only with the same filters and sort it was issued for. A bad value, a parameter sent twice or an unknown parameter gets 400 problem+json naming the parameter.
- `api/openapi.yaml` and the generated client in `web/` are regenerated to match.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `posts`: "List posts" becomes a paged list of summaries (no `body`), last updated first; the "Post representation" scenario on fields covers single posts only. New requirements for paging, the filters, the sorting, and the checks on the list's query parameters.
- `api-contract`: the component `PostList` is replaced by `StudioPostSummary` and `StudioPostPage` (15 names instead of 14), and `GET /studio/posts` documents 400 and its query parameters.

## Out of scope

- The studio app (`studio/`) and its list page: the next change, built on this one.
- Title or text search. Added to `docs/backlog.md`; the filters cover a few dozen posts.
- Total counts (for example "Drafts (3)"), page numbers and previous-page cursors.
- Post statistics (views, reads). They need view tracking and a privacy decision first, and get their own change.
- Sorting by title, filtering by date range or by several tags at once.
- Bulk actions (publish or delete several posts).
- Authentication: the `/studio` routes stay open until the login change, and the studio isn't deployed before then.
- A new index or migration (see design.md).

## Impact

- Code: `api/src/posts/` (the studio list route, its query schema and response schemas, a new store method replacing `list()`, the cursor module generalised to the studio list's sort keys), `api/src/problem.ts` (messages for enum values and `tag`), `api/src/openapi/components.ts` (component names).
- Tests: `api/src/posts/posts.test.ts` (the list tests and the assertions on the old response rewritten for the new behaviour; `store.list()` calls replaced), `api/src/logging.test.ts` (a fake store that overrides `list`), `api/src/openapi/contract.test.ts` (component names), and a few files that call `GET /studio/posts` only as an example route.
- Generated files: `api/openapi.yaml`, `web/src/api/gen/` (the client includes the studio operations).
- Docs: `api/README.md` (endpoint table and paging section), `docs/backlog.md` (the studio-list item removed when this ships; title search and counts added).
- No new dependency, no migration.
