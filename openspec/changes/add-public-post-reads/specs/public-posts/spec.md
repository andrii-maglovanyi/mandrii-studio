# Spec Delta

## Purpose

Lets any visitor read the published posts: the list in pages and one post by its slug, without ever learning that a draft exists.

## ADDED Requirements

### Requirement: List published posts
`GET /posts` SHALL respond 200 with `items` and `nextCursor`, paged as in "Public lists are paged". `items` SHALL hold the published posts, newest `publishedAt` first. Each item SHALL hold exactly `slug`, `title`, `publishedAt` and `tags`, and no body. Drafts SHALL never appear, including posts that were published and then unpublished.

#### Scenario: Published posts, newest first
- **WHEN** a post was published on 1 Jan, another on 5 Jan, and a third post is a draft
- **THEN** `GET /posts` responds 200 with `items` holding the 5 Jan post, then the 1 Jan post
- **AND** each item has exactly `slug`, `title`, `publishedAt` and `tags`

#### Scenario: No published posts
- **WHEN** no post is published, though drafts exist
- **THEN** `GET /posts` responds 200 with `items` as an empty array and `nextCursor` null

#### Scenario: Unpublished post leaves the list
- **WHEN** a published post is unpublished
- **THEN** `GET /posts` no longer lists it

### Requirement: Read a published post
`GET /posts/{slug}` SHALL respond 200 with the published post that has that slug, holding exactly `slug`, `title`, `body`, `publishedAt` and `tags`. When no published post has that slug, including when a draft has it, it SHALL respond 404 with a problem+json body, the same for a draft as for an unknown slug.

#### Scenario: Published post
- **WHEN** a published post has the slug "hello-world"
- **THEN** `GET /posts/hello-world` responds 200 with exactly `slug`, `title`, `body`, `publishedAt` and `tags`

#### Scenario: Unknown slug
- **WHEN** no post has the slug "nothing"
- **THEN** `GET /posts/nothing` responds 404 with a problem+json body

#### Scenario: Draft
- **WHEN** a draft has the slug "secret", including one that was published and then unpublished
- **THEN** `GET /posts/secret` responds 404 with the same status and `title` as for an unknown slug, and a `detail` that doesn't say whether the post exists

#### Scenario: Malformed slug
- **WHEN** a client sends `GET /posts/Not%20A%20Slug` or `GET /posts/%00`
- **THEN** the API responds 404 with a problem+json body, the same as for an unknown slug

#### Scenario: Slug too long
- **WHEN** a client sends `GET /posts/{slug}` with a path parameter of more than 100 characters
- **THEN** the API responds 414 with a problem+json body

### Requirement: Public lists are paged
`GET /posts` and `GET /tags/{slug}/posts` SHALL return at most `limit` items (default 20, at most 100) and `nextCursor`: a string when more items follow, `null` when none do. Sending that string as `cursor` SHALL return the items that follow, in the same order, so that walking every page lists each published post once, even when posts share a publication time or one is unpublished between pages.

#### Scenario: Default page size
- **WHEN** 25 posts are published and a client sends `GET /posts`
- **THEN** `items` holds the 20 newest and `nextCursor` is a string
- **AND** `GET /posts?cursor={nextCursor}` returns the other 5 with `nextCursor` null

#### Scenario: Client chooses the page size
- **WHEN** 3 posts are published and a client sends `GET /posts?limit=2`
- **THEN** `items` holds the 2 newest and `nextCursor` is a string

#### Scenario: Last page is full
- **WHEN** 4 posts are published and a client walks `GET /posts?limit=2`
- **THEN** the second page holds 2 items and `nextCursor` null

#### Scenario: Same publication time
- **WHEN** two posts have exactly the same `publishedAt` and a client walks `GET /posts?limit=1`
- **THEN** each of the two appears on exactly one page

#### Scenario: Post unpublished between pages
- **WHEN** a client has the `nextCursor` of a page whose last item is post B, and B is then unpublished
- **THEN** the next page starts with the post that followed B

### Requirement: Paging parameters are checked
`limit` SHALL be a whole number from 1 to 100 written in digits, and `cursor` SHALL be well formed, as every `nextCursor` the API returns is. Any other value, a parameter sent twice, or an unknown query parameter SHALL get 400 with a problem+json body whose `errors` name the parameter. These rules SHALL apply to `GET /posts` and `GET /tags/{slug}/posts`.

#### Scenario: Limit out of range or not a number
- **WHEN** a client sends `GET /posts` with `limit` set to `0`, `101`, `-1`, `1.5`, `abc` or an empty value
- **THEN** the API responds 400 with a problem+json body whose `errors` name `limit`

#### Scenario: Malformed cursor
- **WHEN** a client sends `GET /posts?cursor=abc`, an empty `cursor`, or a `cursor` that decodes to something other than a position in the list
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Unknown parameter
- **WHEN** a client sends `GET /posts?page=2`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `page`

#### Scenario: Parameter sent twice
- **WHEN** a client sends `GET /posts?limit=1&limit=2`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `limit`

#### Scenario: Same checks on a tag's posts
- **WHEN** a client sends `GET /tags/go/posts?limit=0`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `limit`
