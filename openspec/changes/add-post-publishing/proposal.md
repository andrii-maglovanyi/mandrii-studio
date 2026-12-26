# Proposal

## Why

Posts and tags are stored in Postgres, but nothing in the API can publish a post or attach a tag to it. Every post is still a draft forever, and the `tags` and `post_tags` tables are unused. Publishing with tags is the next step of the build plan (12 Jan), and the later contract, web and studio changes all need it.

## What Changes

- Two new owner routes publish and unpublish a post:
  - `PUT /posts/{id}/publication` publishes. The first publication sets `publishedAt`. Publishing an already published post changes nothing.
  - `DELETE /posts/{id}/publication` unpublishes. The post goes back to `draft` and keeps `publishedAt`, so republishing doesn't make it look new.
- A new owner route sets a post's tags: `PUT /posts/{id}/tags` with `{ "tags": ["Machine Learning", ...] }` replaces the whole list. Unknown tags are created. A post has at most 5 tags. Creating tags and replacing the links is one transaction, so a failure leaves no half-applied state.
- The post representation gains `publishedAt` (null for a draft that was never published) and `tags` (`[{ slug, name }]`, sorted by name). Every route that returns a post includes both.
- The slug of a published post is frozen: changing it gets 409.
- Two new public read routes, which show published posts only:
  - `GET /tags` lists tags that have at least one published post, with the number of published posts.
  - `GET /tags/{slug}/posts` lists the published posts of a tag, newest first.
- Tags only on drafts are invisible to the public routes, like the drafts themselves.

## Capabilities

### New Capabilities
- `post-publishing`: publishing and unpublishing a post.
- `post-tags`: setting the tags of a post, how tag names are matched and created, and the all-or-nothing rule.
- `tag-browsing`: the public tag list and the published posts of one tag.

### Modified Capabilities
- `posts`: the post representation gains `publishedAt` and `tags`, and a published post's slug can't change.

## Out of scope

- Public routes for the post list and a post by slug. They come with the OpenAPI contract and the web list (plan: 26 and 28 Jan). Until then, drafts stay visible on the owner routes, which have no login before 7 Mar and aren't deployed.
- Pagination of any list, and an `excerpt` column.
- Login or any access control on the owner routes.
- Renaming or deleting tags, merging tags, and removing tags that no post uses any more.
- Changing a published post's slug through a redirect table.
- Separate add-tag and remove-tag routes.
- Tag names without any ASCII letter or digit (Cyrillic, Japanese): they are rejected for now, and transliteration is recorded as a follow-up.
- Page views, the PDF, RSS, and anything for the contact form.

## Impact

- New: `api/src/tags/` (tag name and slug rules), routes for publication, tags and tag browsing, test helpers for lock waits and a query log in `api/src/testing/`, and tests for each.
- Changed: `api/src/posts/store.ts`, `postgres-store.ts`, `routes.ts`, `schemas.ts` (the one `PostStore` gains the new methods, and every write runs under the post's row lock), `api/src/problem.ts` (a problem can carry a field list from a route), `api/src/db/types.ts` if a column type needs it, and the tests that implement a `PostStore` by hand.
- No new dependency and no new migration: `published_at`, `tags` and `post_tags` already exist.
- Response change for existing clients: every post now has two extra fields, `publishedAt` and `tags`. Nothing is removed. No client exists yet.
