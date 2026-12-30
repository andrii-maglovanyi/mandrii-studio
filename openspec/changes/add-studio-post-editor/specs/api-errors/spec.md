# Spec Delta

## MODIFIED Requirements

### Requirement: Validation errors list each invalid field
A 400 response caused by invalid request input SHALL add an `errors` array to the problem body, with one entry per invalid field holding `field` (the field name, or `""` when the whole body is invalid) and `message`. Each `field` SHALL be cut to its first 200 characters. The array SHALL hold at most 20 entries. When more fields are invalid, it SHALL hold the first 20 and `detail` SHALL say how many there are.

#### Scenario: One invalid field
- **WHEN** a client sends `POST /studio/posts` with a valid `title` and `body` and `slug` "Bad Slug"
- **THEN** the API responds 400 with an `errors` array holding one entry whose `field` is `slug`

#### Scenario: Several missing fields
- **WHEN** a client sends `POST /studio/posts` with an empty JSON object
- **THEN** the `errors` array holds one entry for `body`, and none for `title` or `slug`, which may be left out

#### Scenario: Very long field name
- **WHEN** a client sends `POST /studio/posts` with a valid post plus one unknown field whose name is 900 000 characters
- **THEN** that entry's `field` holds its first 200 characters and the response body is under 2 000 characters

#### Scenario: Thousands of unknown fields
- **WHEN** a client sends `POST /studio/posts` with a valid post plus 10 000 unknown fields
- **THEN** the API responds 400 with an `errors` array of 20 entries
- **AND** `detail` says 10 000 fields are invalid
- **AND** the response body is under 4 000 characters

## ADDED Requirements

### Requirement: Wrong-type messages are readable
A body field of the wrong JSON type SHALL get a message naming the expected type in words: "must be text", "must be text or null", "must be a list" or "must be an object". A whole body of the wrong type SHALL get field `""` with "must be a JSON object". Such a message SHALL NOT name a JSON Schema keyword or a type list such as "string,null".

#### Scenario: Title is a number
- **WHEN** a client sends `POST /studio/posts` with `title` 42 and a valid `body`
- **THEN** the API responds 400 with one `errors` entry for `title` whose `message` is "must be text or null"

#### Scenario: Body is a number
- **WHEN** a client sends `PATCH /studio/posts/{id}` with `body` 42
- **THEN** the `errors` entry for `body` reads "must be text"

#### Scenario: Tags are not a list
- **WHEN** a client sends `PUT /studio/posts/{id}/tags` with `tags` "go", and again with `tags` `[42]`
- **THEN** the entry for `tags` reads "must be a list", and the entry for `tags.0` reads "must be text"

#### Scenario: Body is not an object
- **WHEN** a client sends `POST /studio/posts` with the JSON body `[]`
- **THEN** the API responds 400 with an `errors` entry whose `field` is `""` and `message` is "must be a JSON object"
