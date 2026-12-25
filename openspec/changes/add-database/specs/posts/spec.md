# Spec Delta

## ADDED Requirements

### Requirement: Posts survive restarts
Posts SHALL be stored in the database, so a post created through the API SHALL still be there after the API restarts. When the database doesn't answer, a posts request SHALL get a 500 problem+json response within 10 seconds instead of waiting longer. Once the database answers again, posts requests SHALL succeed without restarting the API.

#### Scenario: API restarts
- **WHEN** a client creates a post, the API stops, and a new API process starts
- **THEN** `GET /posts/{id}` on the new process responds 200 with that post

#### Scenario: Database unreachable
- **WHEN** the database stops answering and a client sends `GET /posts`
- **THEN** the API responds 500 with a problem+json body within 10 seconds of the request

#### Scenario: Query takes too long
- **WHEN** a database query for a posts request runs longer than 5 seconds
- **THEN** the query is cancelled and the API responds 500 with a problem+json body

#### Scenario: Database comes back
- **WHEN** the database restarts while the API is running, dropping the API's open connections
- **AND** a client sends `GET /posts` after the database accepts connections again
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

## MODIFIED Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title`, `slug`, `body`, `status`, `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). `status` SHALL be `"draft"` or `"published"`. Posts created through the API are drafts (see "Create a draft post").

#### Scenario: Post fields
- **WHEN** a client reads any post
- **THEN** the object contains exactly `id`, `title`, `slug`, `body`, `status`, `createdAt` and `updatedAt`
- **AND** `status` is `"draft"` or `"published"`

#### Scenario: Published post is read
- **WHEN** a post with status `published` is in storage and a client sends `GET /posts/{id}` for it
- **THEN** the API responds 200 with `status` `"published"`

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
- **WHEN** a client sends `POST /posts` or `PATCH /posts/{id}` with a `title` or `body` containing U+0000
- **THEN** the API responds 400 with a problem+json body naming that field
- **AND** no post is created or changed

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

#### Scenario: Two creates with the same slug at once
- **WHEN** two clients send `POST /posts` with `slug` "hello-world" at the same time and no post has that slug
- **THEN** one gets 201 and the other gets 409 with a problem+json body
- **AND** exactly one post has that slug
