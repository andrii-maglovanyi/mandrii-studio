# Spec Delta

## ADDED Requirements

### Requirement: Error bodies carry the request id
Every problem+json body SHALL include `requestId`, an extension member holding the same value as the response's `X-Request-Id` header, so a person who only sees the body can still find the request in the logs.

#### Scenario: Client error
- **WHEN** a client sends `POST /posts` with `X-Request-Id: trace-1` and an invalid body
- **THEN** the 400 body has `requestId` `trace-1`

#### Scenario: Generated id
- **WHEN** a client sends `GET /nothing-here` without an `X-Request-Id` header
- **THEN** the 404 body's `requestId` equals the response's `X-Request-Id` header

#### Scenario: Malformed URL
- **WHEN** a client sends `GET /posts/%E0%A4%A`
- **THEN** the 400 body's `requestId` equals the response's `X-Request-Id` header

#### Scenario: Server failure
- **WHEN** handling a request throws an unexpected error
- **THEN** the 500 body's `requestId` equals the response's `X-Request-Id` header and the id in the error-level log line

## MODIFIED Requirements

### Requirement: Validation errors list each invalid field
A 400 response caused by invalid request input SHALL add an `errors` array to the problem body, with one entry per invalid field holding `field` (the field name, or `""` when the whole body is invalid) and `message`. The array SHALL hold at most 20 entries. When more fields are invalid, it SHALL hold the first 20 and `detail` SHALL say how many there are.

#### Scenario: One invalid field
- **WHEN** a client sends `POST /posts` with a valid `title` and `body` and `slug` "Bad Slug"
- **THEN** the API responds 400 with an `errors` array holding one entry whose `field` is `slug`

#### Scenario: Several missing fields
- **WHEN** a client sends `POST /posts` with an empty JSON object
- **THEN** the `errors` array holds one entry each for `title`, `slug` and `body`

#### Scenario: Thousands of unknown fields
- **WHEN** a client sends `POST /posts` with a valid post plus 10 000 unknown fields
- **THEN** the API responds 400 with an `errors` array of 20 entries
- **AND** `detail` says 10 000 fields are invalid
- **AND** the response body is under 4 000 characters
