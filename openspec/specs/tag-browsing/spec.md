# tag-browsing Specification

## Purpose

Lets any visitor list the tags readers can browse and the published posts of one tag, without ever learning that a draft exists.

## Requirements

### Requirement: List tags
`GET /tags` SHALL respond 200 with `items`, one entry per tag that has at least one published post, each with `slug`, `name` and `postCount` (the number of published posts with that tag), sorted by lowercase name, comparing characters by code point (names are unique ignoring case, so there are no ties).

#### Scenario: Tags with published posts
- **WHEN** the tag "Go" is on two published posts and one draft, and the tag "Rust" is on one published post
- **THEN** `GET /tags` responds 200 with `items` of "Go" with `postCount` 2, then "Rust" with `postCount` 1

#### Scenario: Tag only on drafts
- **WHEN** a tag is carried only by drafts, or by no post
- **THEN** `GET /tags` does not list it

#### Scenario: No tags
- **WHEN** no published post has a tag
- **THEN** `GET /tags` responds 200 with `items` as an empty array

#### Scenario: Mixed case names
- **WHEN** published posts carry the tags "apple", "Banana" and "cherry"
- **THEN** `GET /tags` lists "apple", "Banana", "cherry" in that order

### Requirement: List the published posts of a tag
`GET /tags/{slug}/posts` SHALL respond 200 with `items`, the published posts that carry the tag, newest `publishedAt` first, and `nextCursor`, paged as in public-posts. Each item holds `slug`, `title`, `publishedAt` and `tags`, and no body. A request without `cursor` that finds no published post with the tag, and a request with a malformed slug whose query parameters are valid, SHALL get 404 with a problem+json body, so a visitor can't tell a draft-only tag from an unknown one.

#### Scenario: Published posts of a tag
- **WHEN** the tag "go" is on a post published on 1 Jan, a post published on 5 Jan and a draft
- **THEN** `GET /tags/go/posts` responds 200 with the 5 Jan post, then the 1 Jan post, and `nextCursor` null
- **AND** each item has exactly `slug`, `title`, `publishedAt` and `tags`

#### Scenario: Untitled post of a tag
- **WHEN** the tag "go" is on a published post without a title
- **THEN** its item in `GET /tags/go/posts` has `title` null

#### Scenario: Posts of a tag in pages
- **WHEN** the tag "go" is on 3 published posts and a client sends `GET /tags/go/posts?limit=2`
- **THEN** the API responds 200 with the 2 newest and a `nextCursor` string
- **AND** `GET /tags/go/posts?limit=2&cursor={nextCursor}` responds 200 with the third and `nextCursor` null

#### Scenario: Cursor past the tag's last post
- **WHEN** a client holds a `nextCursor` from `GET /tags/go/posts`, and the posts that followed it are then unpublished
- **THEN** `GET /tags/go/posts?cursor={nextCursor}` responds 200 with `items` as an empty array and `nextCursor` null

#### Scenario: Unknown tag
- **WHEN** no tag has the slug "nothing"
- **THEN** `GET /tags/nothing/posts` responds 404 with a problem+json body

#### Scenario: Tag only on drafts
- **WHEN** a tag exists and only drafts carry it
- **THEN** `GET /tags/{slug}/posts` responds 404 with the same status and `title` as for an unknown tag, and a `detail` that doesn't say whether the tag exists

#### Scenario: Malformed slug
- **WHEN** a client sends `GET /tags/Not%20A%20Slug/posts` or `GET /tags/%00/posts`, with or without a well-formed `cursor`
- **THEN** the API responds 404 with a problem+json body, the same as for an unknown tag

#### Scenario: Malformed slug with an invalid query parameter
- **WHEN** a client sends `GET /tags/%00/posts?limit=0`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `limit`, because the query parameters are checked first

#### Scenario: Slug too long
- **WHEN** a client sends `GET /tags/{slug}/posts` with a path parameter of more than 100 characters
- **THEN** the API responds 414 with a problem+json body
