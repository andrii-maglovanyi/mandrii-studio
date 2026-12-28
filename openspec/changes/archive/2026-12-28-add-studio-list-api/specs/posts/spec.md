## MODIFIED Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title`, `slug`, `body`, `status`, `publishedAt` (ISO 8601 UTC timestamp, or null for a post never published), `tags` (an array of `{ slug, name }`) and `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). `status` SHALL be `"draft"` or `"published"`. Posts are created as drafts (see "Create a draft post") and published through `PUT /studio/posts/{id}/publication`.

#### Scenario: Post fields
- **WHEN** a client creates, reads or changes a post
- **THEN** the object contains exactly `id`, `title`, `slug`, `body`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`
- **AND** `status` is `"draft"` or `"published"`

#### Scenario: New draft
- **WHEN** a client creates a post
- **THEN** the post has `publishedAt` null and `tags` as an empty array

#### Scenario: Published post is read
- **WHEN** a post with status `published` is in storage and a client sends `GET /studio/posts/{id}` for it
- **THEN** the API responds 200 with `status` `"published"` and a `publishedAt` time

#### Scenario: Tags are sorted
- **WHEN** a post carries the tags "apple", "Banana" and "cherry"
- **THEN** `tags` lists "apple", "Banana", "cherry": sorted by lowercase name, comparing characters by code point (names are unique ignoring case, so there are no ties)

#### Scenario: Tags on every route
- **WHEN** a post carries two tags and a client lists, reads or changes that post
- **THEN** each response shows both tags in `tags`

#### Scenario: Internal fields never leave the server
- **WHEN** storage holds a field outside the representation for a post, such as an internal note
- **AND** a client creates, lists, reads or changes that post
- **THEN** no response contains that field

### Requirement: List posts
`GET /studio/posts` SHALL respond 200 with `items` and `nextCursor`. `items` SHALL hold posts of every status, drafts included, as summaries holding every post field except `body`, last updated first unless the client chooses another order. Paging SHALL follow "Studio list is paged".

#### Scenario: Posts exist
- **WHEN** posts A, B and C were created in that order, and A was then changed
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` holding A, C, B
- **AND** `nextCursor` is null

#### Scenario: List item fields
- **WHEN** a client sends `GET /studio/posts` and a post is listed
- **THEN** its item contains exactly `id`, `title`, `slug`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`, with the same values `GET /studio/posts/{id}` returns

#### Scenario: Drafts and published posts
- **WHEN** one post is a draft and another is published
- **THEN** `GET /studio/posts` lists both

#### Scenario: No posts
- **WHEN** no posts exist
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` as an empty array and `nextCursor` null

## ADDED Requirements

### Requirement: Studio list is paged
`GET /studio/posts` SHALL return at most `limit` items (default 20) and `nextCursor`: a string when more items follow, `null` when none do. Sending it back as `cursor`, with the same filters and sort, SHALL return the items that follow in the same order. In a walk through every page, a post that exists for the whole walk and isn't changed (its tags included), deleted, published or unpublished during it SHALL appear exactly once. Other posts may or may not appear.

#### Scenario: Default page size
- **WHEN** 25 posts exist and a client sends `GET /studio/posts`
- **THEN** `items` holds the 20 last updated and `nextCursor` is a string
- **AND** sending it as `cursor` returns the other 5 with `nextCursor` null

#### Scenario: Smallest and largest page
- **WHEN** 101 posts exist and a client sends `GET /studio/posts?limit=1` and `GET /studio/posts?limit=100`
- **THEN** the responses hold 1 and 100 items, each with a `nextCursor` string

#### Scenario: Last page is full
- **WHEN** 4 posts exist and a client walks `GET /studio/posts?limit=2`
- **THEN** the second page holds 2 items and `nextCursor` null

#### Scenario: Same sort time
- **WHEN** two posts have exactly the same `updatedAt` and a client walks `GET /studio/posts?limit=1`
- **THEN** each of the two appears on exactly one page

#### Scenario: Sort times within one millisecond
- **WHEN** two posts were updated at 10:00:00.123456 and 10:00:00.123457 and a client walks `GET /studio/posts?limit=1`
- **THEN** each of the two appears on exactly one page

#### Scenario: Post deleted between pages
- **WHEN** a client has the `nextCursor` of a page whose last item is post B, and B is then deleted
- **THEN** the next page starts with the post that followed B

### Requirement: Studio list filters
`GET /studio/posts` SHALL accept `status` (`draft` or `published`) to list only posts with that status, and `tag` (a tag slug) to list only posts carrying that tag. When both are sent, a post SHALL match both. A well-formed tag slug that no post carries SHALL give 200 with an empty `items`.

#### Scenario: Only drafts
- **WHEN** two posts are drafts and one is published
- **AND** a client sends `GET /studio/posts?status=draft`
- **THEN** `items` holds the two drafts only

#### Scenario: Unpublished post is a draft
- **WHEN** a post was published and then unpublished
- **THEN** `GET /studio/posts?status=draft` lists it and `GET /studio/posts?status=published` doesn't

#### Scenario: Posts with a tag
- **WHEN** a draft and a published post carry the tag "go" and a third post doesn't
- **AND** a client sends `GET /studio/posts?tag=go`
- **THEN** `items` holds the two posts with the tag, drafts included

#### Scenario: Both filters
- **WHEN** a draft and a published post carry the tag "go"
- **AND** a client sends `GET /studio/posts?status=published&tag=go`
- **THEN** `items` holds only the published post

#### Scenario: Tag no post carries
- **WHEN** no post carries the tag "rust"
- **AND** a client sends `GET /studio/posts?tag=rust`
- **THEN** the API responds 200 with `items` as an empty array and `nextCursor` null

#### Scenario: Filters across pages
- **WHEN** 3 drafts and 2 published posts exist and a client walks `GET /studio/posts?status=draft&limit=2`
- **THEN** the pages hold the 3 drafts, each once, and no published post

### Requirement: Studio list sorting
`GET /studio/posts` SHALL accept `sort` (`updatedAt`, `createdAt` or `publishedAt`; default `updatedAt`) and `order` (`desc` or `asc`; default `desc`). Sorted by `publishedAt`, posts with `publishedAt` null SHALL come after all posts that have one, in both orders. Posts with equal sort values SHALL keep one fixed order, so paging stays exact.

#### Scenario: Oldest created first
- **WHEN** posts A, B and C were created in that order, and A was then changed
- **AND** a client sends `GET /studio/posts?sort=createdAt&order=asc`
- **THEN** `items` holds A, B, C

#### Scenario: Newest published first
- **WHEN** post A was published on 1 Jan, post B on 5 Jan, and post C was never published
- **AND** a client sends `GET /studio/posts?sort=publishedAt`
- **THEN** `items` holds B, A, C

#### Scenario: Oldest published first
- **WHEN** post A was published on 1 Jan, post B on 5 Jan, and post C was never published
- **AND** a client sends `GET /studio/posts?sort=publishedAt&order=asc`
- **THEN** `items` holds A, B, C

#### Scenario: Unpublished post keeps its date
- **WHEN** a post was published on 1 Jan and then unpublished
- **THEN** `GET /studio/posts?sort=publishedAt` places it by 1 Jan, not with the posts never published

#### Scenario: Paging through posts never published
- **WHEN** 1 post is published and 3 were never published, and a client walks `GET /studio/posts?sort=publishedAt&limit=1`, and again with `order=asc`
- **THEN** in both walks the first page holds the published post, the next three pages hold one never-published post each, and every post appears once

### Requirement: Studio list paging parameters are checked
`limit` SHALL be a whole number from 1 to 100 in digits with no leading zero. `cursor` SHALL be a well-formed cursor issued by `GET /studio/posts` with the same `status`, `tag`, `sort` and `order`. Any other value SHALL get 400 with a problem+json body whose `errors` name the parameter.

#### Scenario: Bad limit
- **WHEN** a client sends `GET /studio/posts` with `limit` set to `0`, `101`, `010` or `abc`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `limit`

#### Scenario: Malformed cursor
- **WHEN** a client sends `GET /studio/posts?cursor=abc` or an empty `cursor`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Cursor from another query
- **WHEN** a client has a `nextCursor` from `GET /studio/posts?status=draft`
- **AND** sends it to `GET /studio/posts`, `GET /studio/posts?status=published` or `GET /studio/posts?status=draft&sort=createdAt`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Defaults are the same query
- **WHEN** a client has a `nextCursor` from `GET /studio/posts`
- **AND** sends it to `GET /studio/posts?sort=updatedAt&order=desc`
- **THEN** the API responds 200 with the next page

#### Scenario: Cursor from a public list
- **WHEN** a client sends a `nextCursor` from `GET /posts` to `GET /studio/posts`, or one from `GET /studio/posts` to `GET /posts`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

### Requirement: Studio list filter and sort values are checked
`status`, `sort` and `order` SHALL be one of their listed values, and `tag` SHALL be a well-formed tag slug. Any other value, a parameter sent twice, or an unknown query parameter SHALL get 400 with a problem+json body whose `errors` name the parameter.

#### Scenario: Bad filter or sort value
- **WHEN** a client sends `GET /studio/posts` with `status=archived`, `tag=Not A Slug`, `sort=title` or `order=up`
- **THEN** the API responds 400 with a problem+json body whose `errors` name that parameter

#### Scenario: Unknown or repeated parameter
- **WHEN** a client sends `GET /studio/posts?page=2` or `GET /studio/posts?status=draft&status=published`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `page` or `status`
