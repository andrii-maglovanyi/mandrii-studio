# Proposal

## Why

The production-ready studio list (roadmap item 2 in `docs/backlog.md`) needs two things the API doesn't have: a search box that finds a post by words in its title or body, and a count of posts per status for its tabs or sidebar ("Drafts (3)"). Today `GET /studio/posts` can only filter by status and tag, so finding one post among a few hundred means paging through them, and the only way to count drafts is to walk every page.

## What Changes

- `GET /studio/posts` takes `q`: words to find in a post's title or body. Each word must appear somewhere in the title or body, as part of a word or a whole word ("міст" finds "містом"), ignoring case and stress marks only ("замок" finds "за́мок"). Ukrainian letters stay distinct (і/ї, г/ґ, е/є, и/й), and the apostrophes `'`, `’` and `ʼ` match each other. An untitled post is found by its body. Results keep the chosen sort; there is no relevance ranking.
- `q` combines with `status` and `tag`, and a cursor works only with the same `q` it was issued for.
- `q` is 1 to 100 characters with at least one visible character and no NUL. An empty or blank `q`, a longer one, a NUL or a repeated `q` gets 400 problem+json naming `q`.
- New `GET /studio/posts/counts`: `{ "draft": n, "published": n }`, the number of posts with each status. It takes the same optional `tag` and `q` as the list (but not `status`, paging or sort), so the studio can show either totals or counts for the current search.
- `api/openapi.yaml` and the generated client in `packages/api-client` are regenerated: one new operation (`countStudioPosts`), one new component (`StudioPostCounts`) and the new `q` parameter.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `posts`: new requirements for the studio search and its checks, and for post counts per status and their checks. The cursor rule in "Studio list paging parameters are checked" adds `q` to the query a cursor must match.
- `api-contract`: the served operations gain `GET /studio/posts/counts`, the components gain `StudioPostCounts` (16 names), `q` and the counts route's `tag` stay expanded query parameters, and the counts route documents 400.

## Out of scope

- The studio UI (search box, tabs or sidebar with counts): roadmap item 2, built on this change. Whether its counts follow the search is decided there; the API supports both.
- Relevance ranking, highlighting matches, phrase search with quotes, excluding words (`-word`), and matching inflected forms by stemming. Postgres has no Ukrainian full-text configuration (design.md §2).
- Searching slugs, tags or the public site. The public site has no search.
- Ignoring Markdown syntax: `q` matches the stored Markdown source, so a link's URL can match.
- Matching letters with and without accents (`e` and `é`), or other apostrophe-like characters (`‘`, `` ` ``).
- An index or migration (design.md §6). The "Studio list indexes" backlog item gets the search case.
- A total count of search results or page numbers.
- Authentication: the `/studio` routes stay open until the login change.

## Impact

- Code: `api/src/posts/` (`StudioPostQuery` and a counts query schema, the counts route, the store's list query and a new count method, the cursor scope), `api/src/problem.ts` (the readable `q` message), `api/src/openapi/components.ts` (`StudioPostCounts`).
- Tests: `api/src/posts/` (a new search test file and counts tests), `api/src/openapi/contract.test.ts` (operations, components, parameters, 400).
- Generated files: `api/openapi.yaml`, `packages/api-client/src/gen/`. The studio app compiles unchanged: the new parameter is optional and the new operation unused.
- Docs: `api/README.md` (endpoint table, search and counts in "The studio list"), `docs/backlog.md` (roadmap item 1 removed when this ships; the index item gains search).
- No new dependency (hashing uses `node:crypto`), no migration.
