# Spec Delta

## MODIFIED Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title`, `slug`, `body`, `status`, `publishedAt` (ISO 8601 UTC timestamp, or null for a post never published), `tags` (an array of `{ slug, name }`) and `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). `status` SHALL be `"draft"` or `"published"`. Posts are created as drafts (see "Create a draft post") and published through `PUT /studio/posts/{id}/publication`.

#### Scenario: Post fields
- **WHEN** a client creates, reads or changes a post
- **THEN** the object contains exactly `id`, `title`, `slug`, `body`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`
- **AND** `status` is `"draft"` or `"published"`

#### Scenario: Untitled post
- **WHEN** a client reads a post that has no title
- **THEN** `title` is null, not missing and not an empty string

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

### Requirement: Post field rules
`title` SHALL be null, or a string of 1 to 200 characters that is not only whitespace. `slug` SHALL be 1 to 100 characters of lowercase letters `a-z`, digits and single hyphens, not starting or ending with a hyphen. `body` SHALL be a string of at most 100 000 characters and MAY be empty. No field SHALL contain the NUL character (U+0000), which the database can't store.

#### Scenario: Valid fields
- **WHEN** a client sends `title` "Hello world", `slug` "hello-world" and `body` ""
- **THEN** the fields are accepted

#### Scenario: No title
- **WHEN** a client sends `title` null, `slug` "28-december" and `body` "Went to the sea."
- **THEN** the fields are accepted

#### Scenario: Invalid slug
- **WHEN** a client sends `slug` "Hello World" or "-hello" or "hello--world"
- **THEN** the API responds 400 with a problem+json body naming the `slug` field

#### Scenario: Blank title
- **WHEN** a client sends `title` "   " or ""
- **THEN** the API responds 400 with a problem+json body naming the `title` field, with a message saying it needs a visible character

#### Scenario: Title of the wrong type
- **WHEN** a client sends `title` 42
- **THEN** the API responds 400 with a problem+json body naming the `title` field once

#### Scenario: NUL character
- **WHEN** a client sends `POST /studio/posts` or `PATCH /studio/posts/{id}` with a `title` or `body` containing U+0000
- **THEN** the API responds 400 with a problem+json body naming that field
- **AND** no post is created or changed

### Requirement: Create a draft post
`POST /studio/posts` with a JSON body holding `slug`, `body` and, optionally, `title` SHALL create a post with `status` `"draft"` and respond 201 with the created post and a `Location` header of `/studio/posts/{id}`. A `title` that is omitted or null SHALL create a post without a title.

#### Scenario: Valid post is created
- **WHEN** a client sends `POST /studio/posts` with a valid `title`, `slug` and `body`
- **THEN** the API responds 201
- **AND** the body is the new post with `status` `"draft"` and `createdAt` equal to `updatedAt`
- **AND** the `Location` header is `/studio/posts/{id}` using the new post's `id`

#### Scenario: Post without a title
- **WHEN** a client sends `POST /studio/posts` with a valid `slug` and `body` and no `title`, and again with `title` null
- **THEN** the API responds 201 both times with `title` null

#### Scenario: Required field missing
- **WHEN** a client sends `POST /studio/posts` without `slug` or `body`
- **THEN** the API responds 400 with a problem+json body naming each missing field
- **AND** no post is created

#### Scenario: Unknown or read-only field sent
- **WHEN** a client sends `POST /studio/posts` with a field other than `title`, `slug` and `body`, such as `status` or `id`
- **THEN** the API responds 400 with a problem+json body
- **AND** no post is created

#### Scenario: Body is not valid JSON
- **WHEN** a client sends `POST /studio/posts` with a malformed JSON body
- **THEN** the API responds 400 with a problem+json body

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

#### Scenario: Untitled post in the list
- **WHEN** a post has no title
- **THEN** its item has `title` null, as `GET /studio/posts/{id}` has

#### Scenario: Drafts and published posts
- **WHEN** one post is a draft and another is published
- **THEN** `GET /studio/posts` lists both

#### Scenario: No posts
- **WHEN** no posts exist
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` as an empty array and `nextCursor` null

### Requirement: Change a post
`PATCH /studio/posts/{id}` with a JSON body holding one or more of `title`, `slug` and `body` SHALL change only the fields sent, set `updatedAt` to the time of the change, and respond 200 with the updated post. `title` null SHALL remove the post's title. `id`, `status` and `createdAt` SHALL NOT change. The `slug` of a published post SHALL NOT change: a different slug gets 409.

#### Scenario: Only the sent field changes
- **WHEN** a client sends `PATCH /studio/posts/{id}` with only `title` "New title"
- **THEN** the API responds 200
- **AND** the post's `title` is "New title" while `slug` and `body` keep their previous values
- **AND** `updatedAt` is later than or equal to the previous `updatedAt` and `createdAt` is unchanged

#### Scenario: Title removed
- **WHEN** a client sends `PATCH /studio/posts/{id}` with `title` null for a post titled "Hello"
- **THEN** the API responds 200 with `title` null
- **AND** `GET /studio/posts/{id}` then returns `title` null

#### Scenario: Title added
- **WHEN** a client sends `PATCH /studio/posts/{id}` with `title` "Hello" for a post without a title
- **THEN** the API responds 200 with `title` "Hello"

#### Scenario: Title not sent
- **WHEN** a client sends `PATCH /studio/posts/{id}` with only `body` for a post without a title
- **THEN** the API responds 200 and `title` is still null

#### Scenario: Post keeps its own slug
- **WHEN** a client sends `PATCH /studio/posts/{id}` with the post's current `slug`
- **THEN** the API responds 200

#### Scenario: Post does not exist
- **WHEN** a client sends `PATCH /studio/posts/{id}` with an id no post has
- **THEN** the API responds 404 with a problem+json body

#### Scenario: Empty or invalid change
- **WHEN** a client sends `PATCH /studio/posts/{id}` with an empty object, an invalid field value (such as `slug` null or `body` null), or a field other than `title`, `slug` and `body`
- **THEN** the API responds 400 with a problem+json body
- **AND** the post is unchanged

#### Scenario: Slug of a published post
- **WHEN** a client sends `PATCH /studio/posts/{id}` with a different `slug` for a published post
- **THEN** the API responds 409 with a problem+json body
- **AND** the post is unchanged

#### Scenario: Other fields of a published post
- **WHEN** a client sends `PATCH /studio/posts/{id}` with a new `title` for a published post
- **THEN** the API responds 200 with the new title and the same `slug` and `publishedAt`

#### Scenario: Slug of an unpublished post
- **WHEN** a post was published and then unpublished, and a client sends `PATCH /studio/posts/{id}` with a new unused `slug`
- **THEN** the API responds 200 with the new slug

### Requirement: Stored post rules
The database SHALL enforce the post field rules (title, slug and body limits, and unique slugs) and SHALL reject any `status` other than `draft` or `published`. A post's title MAY be NULL. A post with status `published` SHALL have a `published_at` time. A draft MAY keep a `published_at` from an earlier publication.

#### Scenario: Published without a date
- **WHEN** a post with status `published` and no `published_at` is written to the database
- **THEN** the database rejects it

#### Scenario: Published with a date
- **WHEN** a post with status `published` and a `published_at` time is written to the database
- **THEN** it is stored

#### Scenario: Draft keeps its old date
- **WHEN** a published post is set back to `draft` and keeps its `published_at`
- **THEN** the database accepts the change

#### Scenario: Unknown status
- **WHEN** a post with status `archived` is written to the database
- **THEN** the database rejects it

#### Scenario: Rule broken outside the API
- **WHEN** a post with slug "Hello World", a blank or empty title or a 100 001-character body is written to the database directly
- **THEN** the database rejects it

#### Scenario: Valid values pass the database rules
- **WHEN** a post with title "Hello", which has no letter S, slug "hello" and an empty body is written to the database directly
- **THEN** it is stored

#### Scenario: Untitled post stored
- **WHEN** a post with a NULL title is written to the database directly
- **THEN** it is stored
