# Spec Delta

## MODIFIED Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title`, `slug`, `body`, `status`, `publishedAt` (ISO 8601 UTC timestamp, or null for a post never published), `tags` (an array of `{ slug, name }`) and `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). `status` SHALL be `"draft"` or `"published"`. Posts are created as drafts (see "Create a draft post") and published through `PUT /posts/{id}/publication`.

#### Scenario: Post fields
- **WHEN** a client reads any post
- **THEN** the object contains exactly `id`, `title`, `slug`, `body`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`
- **AND** `status` is `"draft"` or `"published"`

#### Scenario: New draft
- **WHEN** a client creates a post
- **THEN** the post has `publishedAt` null and `tags` as an empty array

#### Scenario: Published post is read
- **WHEN** a post with status `published` is in storage and a client sends `GET /posts/{id}` for it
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

### Requirement: Change a post
`PATCH /posts/{id}` with a JSON body holding one or more of `title`, `slug` and `body` SHALL change only the fields sent, set `updatedAt` to the time of the change, and respond 200 with the updated post. `id`, `status` and `createdAt` SHALL NOT change. The `slug` of a published post SHALL NOT change: a different slug gets 409.

#### Scenario: Only the sent field changes
- **WHEN** a client sends `PATCH /posts/{id}` with only `title` "New title"
- **THEN** the API responds 200
- **AND** the post's `title` is "New title" while `slug` and `body` keep their previous values
- **AND** `updatedAt` is later than or equal to the previous `updatedAt` and `createdAt` is unchanged

#### Scenario: Post keeps its own slug
- **WHEN** a client sends `PATCH /posts/{id}` with the post's current `slug`
- **THEN** the API responds 200

#### Scenario: Post does not exist
- **WHEN** a client sends `PATCH /posts/{id}` with an id no post has
- **THEN** the API responds 404 with a problem+json body

#### Scenario: Empty or invalid change
- **WHEN** a client sends `PATCH /posts/{id}` with an empty object, an invalid field value, or a field other than `title`, `slug` and `body`
- **THEN** the API responds 400 with a problem+json body
- **AND** the post is unchanged

#### Scenario: Slug of a published post
- **WHEN** a client sends `PATCH /posts/{id}` with a different `slug` for a published post
- **THEN** the API responds 409 with a problem+json body
- **AND** the post is unchanged

#### Scenario: Other fields of a published post
- **WHEN** a client sends `PATCH /posts/{id}` with a new `title` for a published post
- **THEN** the API responds 200 with the new title and the same `slug` and `publishedAt`

#### Scenario: Slug of an unpublished post
- **WHEN** a post was published and then unpublished, and a client sends `PATCH /posts/{id}` with a new unused `slug`
- **THEN** the API responds 200 with the new slug
