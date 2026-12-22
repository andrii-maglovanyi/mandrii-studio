# posts Specification

## Purpose

Lets the owner create, list, read, change and delete blog posts through the API, with each post addressed by a server-assigned id and identified publicly by a unique slug.

## Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title`, `slug`, `body`, `status`, `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). Every post SHALL have `status` `"draft"`.

#### Scenario: Post fields
- **WHEN** a client reads any post
- **THEN** the object contains exactly `id`, `title`, `slug`, `body`, `status`, `createdAt` and `updatedAt`
- **AND** `status` is `"draft"`

#### Scenario: Internal fields never leave the server
- **WHEN** storage holds a field outside the representation for a post, such as an internal note
- **AND** a client creates, lists, reads or changes that post
- **THEN** no response contains that field

### Requirement: Post field rules
`title` SHALL be a string of 1 to 200 characters that is not only whitespace. `slug` SHALL be 1 to 100 characters of lowercase letters `a-z`, digits and single hyphens, not starting or ending with a hyphen. `body` SHALL be a string of at most 100 000 characters and MAY be empty.

#### Scenario: Valid fields
- **WHEN** a client sends `title` "Hello world", `slug` "hello-world" and `body` ""
- **THEN** the fields are accepted

#### Scenario: Invalid slug
- **WHEN** a client sends `slug` "Hello World" or "-hello" or "hello--world"
- **THEN** the API responds 400 with a problem+json body naming the `slug` field

#### Scenario: Blank title
- **WHEN** a client sends `title` "   "
- **THEN** the API responds 400 with a problem+json body naming the `title` field

### Requirement: Create a draft post
`POST /posts` with a JSON body holding `title`, `slug` and `body` SHALL create a post with `status` `"draft"` and respond 201 with the created post and a `Location` header of `/posts/{id}`.

#### Scenario: Valid post is created
- **WHEN** a client sends `POST /posts` with a valid `title`, `slug` and `body`
- **THEN** the API responds 201
- **AND** the body is the new post with `status` `"draft"` and `createdAt` equal to `updatedAt`
- **AND** the `Location` header is `/posts/{id}` using the new post's `id`

#### Scenario: Required field missing
- **WHEN** a client sends `POST /posts` without `title`, `slug` or `body`
- **THEN** the API responds 400 with a problem+json body naming each missing field
- **AND** no post is created

#### Scenario: Unknown or read-only field sent
- **WHEN** a client sends `POST /posts` with a field other than `title`, `slug` and `body`, such as `status` or `id`
- **THEN** the API responds 400 with a problem+json body
- **AND** no post is created

#### Scenario: Body is not valid JSON
- **WHEN** a client sends `POST /posts` with a malformed JSON body
- **THEN** the API responds 400 with a problem+json body

### Requirement: Slugs are unique
No two posts SHALL share a slug. A create or change that would give a post the slug of another post SHALL be rejected with 409 and leave all posts unchanged.

#### Scenario: Duplicate slug on create
- **WHEN** a post with `slug` "hello-world" exists
- **AND** a client sends `POST /posts` with `slug` "hello-world"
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

### Requirement: List posts
`GET /posts` SHALL respond 200 with a JSON object whose `items` array holds every post, oldest first by creation.

#### Scenario: Posts exist
- **WHEN** two posts were created, A then B
- **AND** a client sends `GET /posts`
- **THEN** the API responds 200 with `items` holding A then B

#### Scenario: No posts
- **WHEN** no posts exist
- **AND** a client sends `GET /posts`
- **THEN** the API responds 200 with `items` as an empty array

### Requirement: Get one post
`GET /posts/{id}` SHALL respond 200 with the post that has that id.

#### Scenario: Post exists
- **WHEN** a client sends `GET /posts/{id}` for an existing post
- **THEN** the API responds 200 with that post

#### Scenario: Post does not exist
- **WHEN** a client sends `GET /posts/{id}` with an id no post has, in any format
- **THEN** the API responds 404 with a problem+json body

### Requirement: Change a post
`PATCH /posts/{id}` with a JSON body holding one or more of `title`, `slug` and `body` SHALL change only the fields sent, set `updatedAt` to the time of the change, and respond 200 with the updated post. `id`, `status` and `createdAt` SHALL NOT change.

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

### Requirement: Delete a post
`DELETE /posts/{id}` SHALL remove the post and respond 204 with no body.

#### Scenario: Post is deleted
- **WHEN** a client sends `DELETE /posts/{id}` for an existing post
- **THEN** the API responds 204 with no body
- **AND** `GET /posts/{id}` then responds 404 and `GET /posts` no longer lists it

#### Scenario: Delete repeated
- **WHEN** a client sends `DELETE /posts/{id}` a second time for the same post
- **THEN** the API responds 404 with a problem+json body
