# api-errors Specification

## Purpose

Gives every API error one machine-readable shape (RFC 9457 problem details), so clients handle failures the same way on every endpoint.

## Requirements

### Requirement: Errors use problem+json
Every error response from the API SHALL use content type `application/problem+json` and a body with RFC 9457 fields `type`, `title`, `status`, `detail` and `instance`, where `status` equals the HTTP status code and `instance` is the path of the request that failed, without its query string.

#### Scenario: Unknown route
- **WHEN** a client sends `GET /nothing-here`
- **THEN** the API responds 404 with content type `application/problem+json`
- **AND** the body has `type`, `title`, `status` 404, `detail` and `instance` `/nothing-here`

#### Scenario: Query string left out of instance
- **WHEN** a client sends `GET /nothing-here?token=abc`
- **THEN** the body's `instance` is `/nothing-here`

#### Scenario: Validation failure
- **WHEN** a client sends `POST /posts` with an invalid body
- **THEN** the API responds 400 with `instance` `/posts`

#### Scenario: Malformed URL
- **WHEN** a client sends `GET /posts/%E0%A4%A`
- **THEN** the API responds 400 with a problem+json body that has an `instance`

#### Scenario: Unexpected server failure
- **WHEN** handling a request throws an unexpected error
- **THEN** the API responds 500 with a problem+json body that has `instance`
- **AND** the body does not include the error message or stack trace

### Requirement: Validation errors list each invalid field
A 400 response caused by invalid request input SHALL add an `errors` array to the problem body, with one entry per invalid field holding `field` (the field name, or `""` when the whole body is invalid) and `message`.

#### Scenario: One invalid field
- **WHEN** a client sends `POST /posts` with a valid `title` and `body` and `slug` "Bad Slug"
- **THEN** the API responds 400 with an `errors` array holding one entry whose `field` is `slug`

#### Scenario: Several missing fields
- **WHEN** a client sends `POST /posts` with an empty JSON object
- **THEN** the `errors` array holds one entry each for `title`, `slug` and `body`

### Requirement: Server errors are logged, not returned
When handling a request fails unexpectedly, the API SHALL write one error-level log entry holding the real error message and the request path. Client errors (4xx) SHALL NOT be logged at error level.

#### Scenario: Unexpected failure is logged once
- **WHEN** handling a request throws an error with message "db password wrong"
- **THEN** exactly one error-level log entry holds "db password wrong"
- **AND** the response body does not contain "db password wrong"

#### Scenario: Client error is not logged as an error
- **WHEN** a client sends `POST /posts` with an invalid body
- **THEN** no error-level log entry is written

#### Scenario: Logged status matches the response
- **WHEN** handling a request fails, either unexpectedly or because the body is invalid
- **THEN** the log entry for that error holds the same status code the response was sent with
