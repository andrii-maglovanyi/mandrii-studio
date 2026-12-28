# Spec Delta

## MODIFIED Requirements

### Requirement: List the published posts of a tag
`GET /tags/{slug}/posts` SHALL respond 200 with `items`, the published posts that carry the tag, newest `publishedAt` first, and `nextCursor`, paged as in public-posts. Each item holds `slug`, `title`, `displayTitle`, `publishedAt` and `tags`, and no body. A request without `cursor` that finds no published post with the tag, and a request with a malformed slug whose query parameters are valid, SHALL get 404 with a problem+json body, so a visitor can't tell a draft-only tag from an unknown one.

#### Scenario: Published posts of a tag
- **WHEN** the tag "go" is on a post published on 1 Jan, a post published on 5 Jan and a draft
- **THEN** `GET /tags/go/posts` responds 200 with the 5 Jan post, then the 1 Jan post, and `nextCursor` null
- **AND** each item has exactly `slug`, `title`, `displayTitle`, `publishedAt` and `tags`

#### Scenario: Untitled post of a tag
- **WHEN** the tag "go" is on a published post without a title whose body starts "Went to the sea today."
- **THEN** its item in `GET /tags/go/posts` has `title` null and `displayTitle` "Went to the sea today"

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
