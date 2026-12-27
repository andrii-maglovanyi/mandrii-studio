# Spec Delta

## MODIFIED Requirements

### Requirement: Log lines carry the request id
Every log line the API writes while handling a request SHALL include that request's id in a `requestId` field, the same value sent in the `X-Request-Id` response header and in error bodies.

#### Scenario: All lines of a request share its id
- **WHEN** a client sends `POST /studio/posts` with `X-Request-Id: trace-1` and an invalid body
- **THEN** every log line written for that request, including the line that records the rejection, has `requestId` `trace-1`

#### Scenario: Server failure is traceable
- **WHEN** handling a request throws an unexpected error
- **THEN** the error-level log line holds the same id as the response's `X-Request-Id` header

### Requirement: Client errors are logged briefly
A 4xx caused by the request, including an unknown route and a malformed URL, SHALL be logged as one info-level line holding the status, the path, the error code when there is one and, for invalid input, the number of invalid fields. It SHALL NOT hold a stack trace or the full list of invalid fields, so the line's size doesn't grow with the request.

#### Scenario: Invalid body
- **WHEN** a client sends `POST /studio/posts` with an empty JSON object
- **THEN** one info-level line holds status 400, path `/studio/posts` and 3 invalid fields
- **AND** no log line holds a stack trace

#### Scenario: Missing post and taken slug
- **WHEN** a client sends `GET /studio/posts/{id}` for a post that doesn't exist, or `POST /studio/posts` with a slug another post uses
- **THEN** exactly one info-level line records the rejection with status 404 or 409 and the path

#### Scenario: Unknown route and malformed URL
- **WHEN** a client sends `GET /nothing-here?token=abc` or `GET /posts/%E0%A4%A?token=abc`
- **THEN** one info-level line records the rejection with status 404 or 400 and the path
- **AND** no log line contains `token=abc`

#### Scenario: Thousands of unknown fields
- **WHEN** a client sends `POST /studio/posts` with 10 000 unknown fields
- **THEN** every log line for that request is under 2 000 characters
