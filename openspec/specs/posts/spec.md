# posts Specification

## Purpose

Lets the owner create, list, read, change and delete blog posts through the API, with each post addressed by a server-assigned id and identified publicly by a unique slug.

## Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title`, `slug`, `body`, `status`, `publishedAt` (ISO 8601 UTC timestamp, or null for a post never published), `tags` (an array of `{ slug, name }`) and `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). `status` SHALL be `"draft"` or `"published"`. Posts are created as drafts (see "Create a draft post") and published through `PUT /studio/posts/{id}/publication`.

#### Scenario: Post fields
- **WHEN** a client reads any post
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

### Requirement: Post field rules
`title` SHALL be a string of 1 to 200 characters that is not only whitespace. `slug` SHALL be 1 to 100 characters of lowercase letters `a-z`, digits and single hyphens, not starting or ending with a hyphen. `body` SHALL be a string of at most 100 000 characters and MAY be empty. No field SHALL contain the NUL character (U+0000), which the database can't store.

#### Scenario: Valid fields
- **WHEN** a client sends `title` "Hello world", `slug` "hello-world" and `body` ""
- **THEN** the fields are accepted

#### Scenario: Invalid slug
- **WHEN** a client sends `slug` "Hello World" or "-hello" or "hello--world"
- **THEN** the API responds 400 with a problem+json body naming the `slug` field

#### Scenario: Blank title
- **WHEN** a client sends `title` "   "
- **THEN** the API responds 400 with a problem+json body naming the `title` field

#### Scenario: NUL character
- **WHEN** a client sends `POST /studio/posts` or `PATCH /studio/posts/{id}` with a `title` or `body` containing U+0000
- **THEN** the API responds 400 with a problem+json body naming that field
- **AND** no post is created or changed

### Requirement: Create a draft post
`POST /studio/posts` with a JSON body holding `title`, `slug` and `body` SHALL create a post with `status` `"draft"` and respond 201 with the created post and a `Location` header of `/studio/posts/{id}`.

#### Scenario: Valid post is created
- **WHEN** a client sends `POST /studio/posts` with a valid `title`, `slug` and `body`
- **THEN** the API responds 201
- **AND** the body is the new post with `status` `"draft"` and `createdAt` equal to `updatedAt`
- **AND** the `Location` header is `/studio/posts/{id}` using the new post's `id`

#### Scenario: Required field missing
- **WHEN** a client sends `POST /studio/posts` without `title`, `slug` or `body`
- **THEN** the API responds 400 with a problem+json body naming each missing field
- **AND** no post is created

#### Scenario: Unknown or read-only field sent
- **WHEN** a client sends `POST /studio/posts` with a field other than `title`, `slug` and `body`, such as `status` or `id`
- **THEN** the API responds 400 with a problem+json body
- **AND** no post is created

#### Scenario: Body is not valid JSON
- **WHEN** a client sends `POST /studio/posts` with a malformed JSON body
- **THEN** the API responds 400 with a problem+json body

### Requirement: Slugs are unique
No two posts SHALL share a slug. A create or change that would give a post the slug of another post SHALL be rejected with 409 and leave all posts unchanged.

#### Scenario: Duplicate slug on create
- **WHEN** a post with `slug` "hello-world" exists
- **AND** a client sends `POST /studio/posts` with `slug` "hello-world"
- **THEN** the API responds 409 with a problem+json body
- **AND** no post is created

#### Scenario: Duplicate slug on change
- **WHEN** posts with slugs "first" and "second" exist
- **AND** a client sends `PATCH` to the "second" post with `slug` "first"
- **THEN** the API responds 409 with a problem+json body
- **AND** the "second" post is unchanged

#### Scenario: Slug of a deleted post can be reused
- **WHEN** the post with `slug` "hello-world" has been deleted
- **AND** a client creates a post with `slug` "hello-world"
- **THEN** the API responds 201

#### Scenario: Two creates with the same slug at once
- **WHEN** two clients send `POST /studio/posts` with `slug` "hello-world" at the same time and no post has that slug
- **THEN** one gets 201 and the other gets 409 with a problem+json body
- **AND** exactly one post has that slug

### Requirement: List posts
`GET /studio/posts` SHALL respond 200 with a JSON object whose `items` array holds every post, oldest first by creation.

#### Scenario: Posts exist
- **WHEN** two posts were created, A then B
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` holding A then B

#### Scenario: No posts
- **WHEN** no posts exist
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` as an empty array

### Requirement: Get one post
`GET /studio/posts/{id}` SHALL respond 200 with the post that has that id.

#### Scenario: Post exists
- **WHEN** a client sends `GET /studio/posts/{id}` for an existing post
- **THEN** the API responds 200 with that post

#### Scenario: Post does not exist
- **WHEN** a client sends `GET /studio/posts/{id}` with an id no post has, in any format
- **THEN** the API responds 404 with a problem+json body

### Requirement: Change a post
`PATCH /studio/posts/{id}` with a JSON body holding one or more of `title`, `slug` and `body` SHALL change only the fields sent, set `updatedAt` to the time of the change, and respond 200 with the updated post. `id`, `status` and `createdAt` SHALL NOT change. The `slug` of a published post SHALL NOT change: a different slug gets 409.

#### Scenario: Only the sent field changes
- **WHEN** a client sends `PATCH /studio/posts/{id}` with only `title` "New title"
- **THEN** the API responds 200
- **AND** the post's `title` is "New title" while `slug` and `body` keep their previous values
- **AND** `updatedAt` is later than or equal to the previous `updatedAt` and `createdAt` is unchanged

#### Scenario: Post keeps its own slug
- **WHEN** a client sends `PATCH /studio/posts/{id}` with the post's current `slug`
- **THEN** the API responds 200

#### Scenario: Post does not exist
- **WHEN** a client sends `PATCH /studio/posts/{id}` with an id no post has
- **THEN** the API responds 404 with a problem+json body

#### Scenario: Empty or invalid change
- **WHEN** a client sends `PATCH /studio/posts/{id}` with an empty object, an invalid field value, or a field other than `title`, `slug` and `body`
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

### Requirement: Delete a post
`DELETE /studio/posts/{id}` SHALL remove the post and respond 204 with no body.

#### Scenario: Post is deleted
- **WHEN** a client sends `DELETE /studio/posts/{id}` for an existing post
- **THEN** the API responds 204 with no body
- **AND** `GET /studio/posts/{id}` then responds 404 and `GET /studio/posts` no longer lists it

#### Scenario: Delete repeated
- **WHEN** a client sends `DELETE /studio/posts/{id}` a second time for the same post
- **THEN** the API responds 404 with a problem+json body

### Requirement: Posts survive restarts
Posts SHALL be stored in the database, so a post created through the API SHALL still be there after the API restarts. When the database doesn't answer, a posts request SHALL get a 500 problem+json response within 10 seconds instead of waiting longer. Once the database answers again, posts requests SHALL succeed without restarting the API.

#### Scenario: API restarts
- **WHEN** a client creates a post, the API stops, and a new API process starts
- **THEN** `GET /studio/posts/{id}` on the new process responds 200 with that post

#### Scenario: Database unreachable
- **WHEN** the database stops answering and a client sends `GET /studio/posts`
- **THEN** the API responds 500 with a problem+json body within 10 seconds of the request

#### Scenario: Query takes too long
- **WHEN** a database query for a posts request runs longer than 5 seconds
- **THEN** the query is cancelled and the API responds 500 with a problem+json body

#### Scenario: Database comes back
- **WHEN** the database restarts while the API is running, dropping the API's open connections
- **AND** a client sends `GET /studio/posts` after the database accepts connections again
- **THEN** the API responds 200

### Requirement: Stored post rules
The database SHALL enforce the post field rules (title, slug and body limits, and unique slugs) and SHALL reject any `status` other than `draft` or `published`. A post with status `published` SHALL have a `published_at` time. A draft MAY keep a `published_at` from an earlier publication.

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
- **WHEN** a post with slug "Hello World", a blank title or a 100 001-character body is written to the database directly
- **THEN** the database rejects it

#### Scenario: Valid values pass the database rules
- **WHEN** a post with title "Hello", which has no letter S, slug "hello" and an empty body is written to the database directly
- **THEN** it is stored

### Requirement: A post body is Markdown source
A post's `body` SHALL be Markdown source (CommonMark plus GitHub Flavored Markdown). The API SHALL store and return it exactly as sent, on the owner routes and the public routes, without rendering, escaping or trimming it; how it is displayed is the client's concern (the public site's rules are in the `public-site` capability).

#### Scenario: Markdown stored unchanged
- **WHEN** a client creates a post whose body is `# Title\n\n**bold** <b>raw</b>`
- **THEN** `GET /studio/posts/{id}` returns that exact string as `body`

#### Scenario: Surrounding whitespace kept
- **WHEN** a client creates a post whose body starts and ends with blank lines
- **THEN** the returned `body` keeps them

#### Scenario: Public read unchanged
- **WHEN** that post is published and read with `GET /posts/{slug}`
- **THEN** its `body` is the exact string that was sent
