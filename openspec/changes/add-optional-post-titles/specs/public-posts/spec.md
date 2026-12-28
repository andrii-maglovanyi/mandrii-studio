# Spec Delta

## MODIFIED Requirements

### Requirement: List published posts
`GET /posts` SHALL respond 200 with `items` and `nextCursor`, paged as in "Public lists are paged". `items` SHALL hold the published posts, newest `publishedAt` first. Each item SHALL hold exactly `slug`, `title`, `displayTitle`, `publishedAt` and `tags`, and no body. `title` and `displayTitle` SHALL follow the posts capability: `title` is null for a post without one. Drafts SHALL never appear, including posts that were published and then unpublished.

#### Scenario: Published posts, newest first
- **WHEN** a post was published on 1 Jan, another on 5 Jan, and a third post is a draft
- **THEN** `GET /posts` responds 200 with `items` holding the 5 Jan post, then the 1 Jan post
- **AND** each item has exactly `slug`, `title`, `displayTitle`, `publishedAt` and `tags`

#### Scenario: Untitled post in the list
- **WHEN** a published post has no title and its body starts "Went to the sea today."
- **THEN** its item has `title` null and `displayTitle` "Went to the sea today"

#### Scenario: No published posts
- **WHEN** no post is published, though drafts exist
- **THEN** `GET /posts` responds 200 with `items` as an empty array and `nextCursor` null

#### Scenario: Unpublished post leaves the list
- **WHEN** a published post is unpublished
- **THEN** `GET /posts` no longer lists it

### Requirement: Read a published post
`GET /posts/{slug}` SHALL respond 200 with the published post that has that slug, holding exactly `slug`, `title`, `displayTitle`, `body`, `publishedAt` and `tags`. When no published post has that slug, including when a draft has it, it SHALL respond 404 with a problem+json body, the same for a draft as for an unknown slug.

#### Scenario: Published post
- **WHEN** a published post has the slug "hello-world"
- **THEN** `GET /posts/hello-world` responds 200 with exactly `slug`, `title`, `displayTitle`, `body`, `publishedAt` and `tags`

#### Scenario: Untitled published post
- **WHEN** a published post has no title and an empty body, and was published at `2026-12-27T23:30:00.000Z`
- **THEN** `GET /posts/{slug}` responds 200 with `title` null and `displayTitle` "27 December 2026", the same as its item in `GET /posts`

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
