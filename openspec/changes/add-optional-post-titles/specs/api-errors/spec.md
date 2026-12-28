# Spec Delta

## MODIFIED Requirements

### Requirement: Validation errors list each invalid field
A 400 response caused by invalid request input SHALL add an `errors` array to the problem body, with one entry per invalid field holding `field` (the field name, or `""` when the whole body is invalid) and `message`. Each `field` SHALL be cut to its first 200 characters. The array SHALL hold at most 20 entries. When more fields are invalid, it SHALL hold the first 20 and `detail` SHALL say how many there are.

#### Scenario: One invalid field
- **WHEN** a client sends `POST /studio/posts` with a valid `title` and `body` and `slug` "Bad Slug"
- **THEN** the API responds 400 with an `errors` array holding one entry whose `field` is `slug`

#### Scenario: Several missing fields
- **WHEN** a client sends `POST /studio/posts` with an empty JSON object
- **THEN** the `errors` array holds one entry each for `slug` and `body`, and none for `title`, which may be left out

#### Scenario: Very long field name
- **WHEN** a client sends `POST /studio/posts` with a valid post plus one unknown field whose name is 900 000 characters
- **THEN** that entry's `field` holds its first 200 characters and the response body is under 2 000 characters

#### Scenario: Thousands of unknown fields
- **WHEN** a client sends `POST /studio/posts` with a valid post plus 10 000 unknown fields
- **THEN** the API responds 400 with an `errors` array of 20 entries
- **AND** `detail` says 10 000 fields are invalid
- **AND** the response body is under 4 000 characters
