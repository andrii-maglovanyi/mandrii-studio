# Spec Delta

## ADDED Requirements

### Requirement: Posts survive restarts
Posts SHALL be stored in the database, so a post created through the API SHALL still be there after the API restarts. When the database doesn't answer within 5 seconds, a posts request SHALL get a 500 problem+json response instead of waiting longer.

#### Scenario: API restarts
- **WHEN** a client creates a post, the API stops, and a new API process starts
- **THEN** `GET /posts/{id}` on the new process responds 200 with that post

#### Scenario: Database unreachable
- **WHEN** the database stops answering and a client sends `GET /posts`
- **THEN** the API responds 500 with a problem+json body within 10 seconds of the request

#### Scenario: Query takes too long
- **WHEN** a database query for a posts request runs longer than 5 seconds
- **THEN** the query is cancelled and the API responds 500 with a problem+json body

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

## MODIFIED Requirements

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
