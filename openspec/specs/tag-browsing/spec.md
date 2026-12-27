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
`GET /tags/{slug}/posts` SHALL respond 200 with `items`, the published posts that carry the tag, newest `publishedAt` first. Each item holds `slug`, `title`, `publishedAt` and `tags`, and no body. When no published post carries the tag, including when the tag does not exist, it SHALL respond 404 with a problem+json body, so a visitor can't tell a draft-only tag from an unknown one.

#### Scenario: Published posts of a tag
- **WHEN** the tag "go" is on a post published on 1 Jan, a post published on 5 Jan and a draft
- **THEN** `GET /tags/go/posts` responds 200 with the 5 Jan post, then the 1 Jan post
- **AND** each item has exactly `slug`, `title`, `publishedAt` and `tags`

#### Scenario: Unknown tag
- **WHEN** no tag has the slug "nothing"
- **THEN** `GET /tags/nothing/posts` responds 404 with a problem+json body

#### Scenario: Tag only on drafts
- **WHEN** a tag exists and only drafts carry it
- **THEN** `GET /tags/{slug}/posts` responds 404 with the same status and `title` as for an unknown tag, and a `detail` that doesn't say whether the tag exists

#### Scenario: Malformed slug
- **WHEN** a client sends `GET /tags/Not%20A%20Slug/posts` or `GET /tags/%00/posts`
- **THEN** the API responds 404 with a problem+json body, the same as for an unknown tag

#### Scenario: Slug too long
- **WHEN** a client sends `GET /tags/{slug}/posts` with a path parameter of more than 100 characters
- **THEN** the API responds 414 with a problem+json body
