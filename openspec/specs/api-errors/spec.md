# api-errors Specification

## Purpose

Gives every API error one machine-readable shape (RFC 9457 problem details), so clients handle failures the same way on every endpoint.

## Requirements

### Requirement: Errors use problem+json
Every error response the API builds SHALL use content type `application/problem+json` and a body with RFC 9457 fields `type`, `title`, `status`, `detail` and `instance`, where `status` equals the HTTP status code and `instance` is the path of the request that failed, without its query string. Responses Node's HTTP parser sends before a request exists (malformed HTTP, oversized headers) are outside this rule.

#### Scenario: Unknown route
- **WHEN** a client sends `GET /nothing-here`
- **THEN** the API responds 404 with content type `application/problem+json`
- **AND** the body has `type`, `title`, `status` 404, `detail` and `instance` `/nothing-here`

#### Scenario: Query string left out of instance
- **WHEN** a client sends `GET /nothing-here?token=abc`
- **THEN** the body's `instance` is `/nothing-here`

#### Scenario: Validation failure
- **WHEN** a client sends `POST /studio/posts` with an invalid body
- **THEN** the API responds 400 with `instance` `/studio/posts`

#### Scenario: Malformed URL
- **WHEN** a client sends `GET /posts/%E0%A4%A`
- **THEN** the API responds 400 with a problem+json body that has an `instance`

#### Scenario: Unexpected server failure
- **WHEN** handling a request throws an unexpected error
- **THEN** the API responds 500 with a problem+json body that has `instance`
- **AND** the body does not include the error message or stack trace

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

### Requirement: Server errors are logged, not returned
When handling a request fails unexpectedly, the API SHALL write one error-level log entry holding the real error message and the request path. Client errors (4xx) SHALL NOT be logged at error level.

#### Scenario: Unexpected failure is logged once
- **WHEN** handling a request throws an error with message "db password wrong"
- **THEN** exactly one error-level log entry holds "db password wrong"
- **AND** the response body does not contain "db password wrong"

#### Scenario: Client error is not logged as an error
- **WHEN** a client sends `POST /studio/posts` with an invalid body
- **THEN** no error-level log entry is written

#### Scenario: Logged status matches the response
- **WHEN** handling a request fails, either unexpectedly or because the body is invalid
- **THEN** the log entry for that error holds the same status code the response was sent with

### Requirement: Error bodies carry the request id
Every problem+json body SHALL include `requestId`, an extension member holding the same value as the response's `X-Request-Id` header, so a person who only sees the body can still find the request in the logs.

#### Scenario: Client error
- **WHEN** a client sends `POST /studio/posts` with `X-Request-Id: trace-1` and an invalid body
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

### Requirement: Client-error details are safe to show
A 4xx body's `detail` SHALL never be an error's own message. Fastify's client errors (invalid or empty JSON, body too large, unsupported media type, wrong content length) SHALL get a fixed text chosen by their error code. A malformed URL SHALL get `The request URL is malformed.` and an overlong URL parameter 414 with `The request URL is too long.`. Any other 4xx SHALL get a generic `detail`.

#### Scenario: Application error with a 4xx status
- **WHEN** handling a request throws an error with status 400 and message "secret=db-password"
- **THEN** the API responds 400 and the body does not contain "secret=db-password"

#### Scenario: Error that borrows a Fastify code
- **WHEN** handling a request throws an error with status 400, Fastify's invalid-JSON code and message "forged-secret"
- **THEN** the body's `detail` is the fixed invalid-JSON text and does not contain "forged-secret"

#### Scenario: Overlong URL parameter
- **WHEN** a client sends `GET /studio/posts/` followed by an id longer than Fastify's parameter limit
- **THEN** the API responds 414 with `detail` `The request URL is too long.`

#### Scenario: Malformed JSON
- **WHEN** a client sends `POST /studio/posts` with a malformed JSON body
- **THEN** the 400 body's `detail` says the body is not valid JSON

#### Scenario: Malformed URL with a query string
- **WHEN** a client sends `GET /posts/%E0%A4%A?token=abc`
- **THEN** the 400 body's `detail` is `The request URL is malformed.` and the body does not contain `token=abc`
