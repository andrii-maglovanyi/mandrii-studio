# api-errors Specification

## Purpose

Gives every API error one machine-readable shape (RFC 9457 problem details), so clients handle failures the same way on every endpoint.

## Requirements

### Requirement: Errors use problem+json
Every error response from the API SHALL use content type `application/problem+json` and a body with RFC 9457 fields `type`, `title`, `status` and `detail`, where `status` equals the HTTP status code.

#### Scenario: Unknown route
- **WHEN** a client sends `GET /nothing-here`
- **THEN** the API responds 404 with content type `application/problem+json`
- **AND** the body has `type`, `title`, `status` 404 and `detail`

#### Scenario: Unexpected server failure
- **WHEN** handling a request throws an unexpected error
- **THEN** the API responds 500 with a problem+json body
- **AND** the body does not include the error message or stack trace

### Requirement: Validation errors list each invalid field
A 400 response caused by invalid request input SHALL add an `errors` array to the problem body, with one entry per invalid field holding `field` (the field name, or `""` when the whole body is invalid) and `message`.

#### Scenario: One invalid field
- **WHEN** a client sends `POST /posts` with a valid `title` and `body` and `slug` "Bad Slug"
- **THEN** the API responds 400 with an `errors` array holding one entry whose `field` is `slug`

#### Scenario: Several missing fields
- **WHEN** a client sends `POST /posts` with an empty JSON object
- **THEN** the `errors` array holds one entry each for `title`, `slug` and `body`
