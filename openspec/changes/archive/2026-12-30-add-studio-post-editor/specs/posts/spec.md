# Spec Delta

## MODIFIED Requirements

### Requirement: Create a draft post
`POST /studio/posts` with a JSON body holding `body` and, optionally, `title` and `slug` SHALL create a post with `status` `"draft"` and respond 201 with the created post and a `Location` header of `/studio/posts/{id}`. A `title` that is omitted or null SHALL create a post without a title. A `slug` that is omitted SHALL be generated as "Generated slugs" says.

#### Scenario: Valid post is created
- **WHEN** a client sends `POST /studio/posts` with a valid `title`, `slug` and `body`
- **THEN** the API responds 201
- **AND** the body is the new post with `status` `"draft"` and `createdAt` equal to `updatedAt`
- **AND** the `Location` header is `/studio/posts/{id}` using the new post's `id`

#### Scenario: Post without a title
- **WHEN** a client sends `POST /studio/posts` with a valid `slug` and `body` and no `title`, and again with `title` null
- **THEN** the API responds 201 both times with `title` null

#### Scenario: Post without a slug
- **WHEN** a client sends `POST /studio/posts` with `title` "Hello world" and `body` "" and no `slug`
- **THEN** the API responds 201 with `slug` "hello-world"

#### Scenario: Required field missing
- **WHEN** a client sends `POST /studio/posts` without `body`
- **THEN** the API responds 400 with a problem+json body naming `body`
- **AND** no post is created

#### Scenario: Slug of the wrong form
- **WHEN** a client sends `POST /studio/posts` with `slug` null or ""
- **THEN** the API responds 400 with a problem+json body naming `slug`
- **AND** no post is created

#### Scenario: Unknown or read-only field sent
- **WHEN** a client sends `POST /studio/posts` with a field other than `title`, `slug` and `body`, such as `status` or `id`
- **THEN** the API responds 400 with a problem+json body
- **AND** no post is created

#### Scenario: Body is not valid JSON
- **WHEN** a client sends `POST /studio/posts` with a malformed JSON body
- **THEN** the API responds 400 with a problem+json body

## ADDED Requirements

### Requirement: Generated slugs
A create without `slug` SHALL take the slug of the title by the tag slug rules ("Tag slugs and matching"), or, when the post has no title or its slug would be empty, the `Europe/London` date on which the API received the request, as `30-december-2026`. A base kept short enough for a suffix SHALL get `-2`, `-3`, and so on when taken, so the create succeeds. A slug the client sends SHALL get no suffix.

#### Scenario: Title gives the slug
- **WHEN** a client creates a post with `title` "Café au lait" and no `slug`
- **THEN** the post's slug is `cafe-au-lait`

#### Scenario: No title
- **WHEN** the API receives a create with no `title` and no `slug` at 23:30 UTC on 30 June 2027
- **THEN** the post's slug is `1-july-2027`, the London date

#### Scenario: Title without ASCII letters
- **WHEN** a client creates a post with `title` "Київ" and no `slug` on 30 December 2026
- **THEN** the post's slug is `30-december-2026`

#### Scenario: Taken slug gets a suffix
- **WHEN** posts with slugs `hello` and `hello-2` exist and a client creates a post with `title` "Hello" and no `slug`
- **THEN** the API responds 201 with slug `hello-3`

#### Scenario: Long title
- **WHEN** a post has the slug made from a 200-character title, and a client creates another post with the same title and no `slug`
- **THEN** the new slug is at most 100 characters, ends in `-2`, and has no hyphen before the suffix's hyphen

#### Scenario: Sent slug is taken
- **WHEN** a post with slug `hello` exists and a client creates a post with `slug` `hello`
- **THEN** the API responds 409 and no post is created

### Requirement: A generated slug taken by another create
When another create takes the chosen slug first, the API SHALL choose again, at most five times in all. When every try is taken, it SHALL respond 409 with a problem saying no free slug was found, not that a slug was taken.

#### Scenario: Two creates at once
- **WHEN** two clients create a post with `title` "Hello" and no `slug` at the same time and no post has a slug starting with `hello`
- **THEN** both get 201, one with `hello` and the other with `hello-2`

#### Scenario: No free slug found
- **WHEN** a create with no `slug` finds its chosen slug taken by another create on every one of its five tries
- **THEN** the API responds 409 with the detail "Couldn't choose a free slug for the post. Try again."
- **AND** no post is created
