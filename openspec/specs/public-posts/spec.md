# public-posts Specification

## Purpose

Lets any visitor read the published posts: the list in pages and one post by its slug, without ever learning that a draft exists.

## Requirements

### Requirement: List published posts
`GET /posts` SHALL respond 200 with `items` and `nextCursor`, paged as in "Public lists are paged". `items` SHALL hold the published posts, newest `publishedAt` first. Each item SHALL hold exactly `slug`, `title`, `publishedAt` and `tags`, and no body. Drafts SHALL never appear, including posts that were published and then unpublished.

#### Scenario: Published posts, newest first
- **WHEN** a post was published on 1 Jan, another on 5 Jan, and a third post is a draft
- **THEN** `GET /posts` responds 200 with `items` holding the 5 Jan post, then the 1 Jan post
- **AND** each item has exactly `slug`, `title`, `publishedAt` and `tags`

#### Scenario: Untitled post in the list
- **WHEN** a published post has no title
- **THEN** its item has `title` null, not missing and not an empty string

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

#### Scenario: Untitled published post
- **WHEN** a published post has no title
- **THEN** `GET /posts/{slug}` responds 200 with `title` null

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
`GET /posts` and `GET /tags/{slug}/posts` SHALL return at most `limit` items (default 20) and `nextCursor`: a string when more items follow, `null` when none do. Sending it as `cursor` SHALL return the items that follow, in the same order. In a walk through every page, a post that stays published throughout SHALL appear exactly once. A post published, unpublished or republished during the walk may or may not appear.

#### Scenario: Default page size
- **WHEN** 25 posts are published and a client sends `GET /posts`
- **THEN** `items` holds the 20 newest and `nextCursor` is a string
- **AND** `GET /posts?cursor={nextCursor}` returns the other 5 with `nextCursor` null

#### Scenario: Client chooses the page size
- **WHEN** 3 posts are published and a client sends `GET /posts?limit=2`
- **THEN** `items` holds the 2 newest and `nextCursor` is a string

#### Scenario: Smallest and largest page
- **WHEN** 101 posts are published and a client sends `GET /posts?limit=1` and `GET /posts?limit=100`
- **THEN** the responses hold 1 and 100 items, each with a `nextCursor` string

#### Scenario: Last page is full
- **WHEN** 4 posts are published and a client walks `GET /posts?limit=2`
- **THEN** the second page holds 2 items and `nextCursor` null

#### Scenario: Same publication time
- **WHEN** two posts have exactly the same `publishedAt` and a client walks `GET /posts?limit=1`
- **THEN** each of the two appears on exactly one page

#### Scenario: Publication times within one millisecond
- **WHEN** two posts were published at 10:00:00.123456 and 10:00:00.123457 and a client walks `GET /posts?limit=1`
- **THEN** each of the two appears on exactly one page

#### Scenario: Post unpublished between pages
- **WHEN** a client has the `nextCursor` of a page whose last item is post B, and B is then unpublished
- **THEN** the next page starts with the post that followed B

### Requirement: Paging parameters are checked
`limit` SHALL be a whole number from 1 to 100, in digits with no leading zero. `cursor` SHALL be a well-formed cursor issued by the same list: `GET /posts`, or `GET /tags/{slug}/posts` for the same slug. Any other value, a parameter sent twice, or an unknown query parameter SHALL get 400 with a problem+json body whose `errors` name the parameter. These rules SHALL apply to both lists.

#### Scenario: Limit out of range or not a number
- **WHEN** a client sends `GET /posts` with `limit` set to `0`, `101`, `010`, `-1`, `1.5`, `abc` or an empty value
- **THEN** the API responds 400 with a problem+json body whose `errors` name `limit`

#### Scenario: Malformed cursor
- **WHEN** a client sends `GET /posts?cursor=abc`, an empty `cursor`, or a `cursor` that decodes to something other than a position in the list, such as a date in year 0000 or 30 February
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Cursor from another list
- **WHEN** a client sends a `nextCursor` from `GET /posts` to `GET /tags/go/posts`, or one from `GET /tags/go/posts` to `GET /posts` or `GET /tags/rust/posts`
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
