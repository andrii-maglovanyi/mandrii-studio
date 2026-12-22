# Spec Delta

## Purpose

Makes the API's logs usable for finding out what happened to a request: one id ties a request's log lines together and can follow it across services, the format suits each mode, and credentials never reach the logs.

## ADDED Requirements

### Requirement: Every response has a request id
The API SHALL send an `X-Request-Id` header on every response, including errors, 404s and the 503 sent during shutdown. When the request carries no valid `X-Request-Id`, the API SHALL generate a new id that is unique per request.

#### Scenario: No id sent
- **WHEN** a client sends `GET /health` without an `X-Request-Id` header
- **THEN** the response has an `X-Request-Id` header with a non-empty value

#### Scenario: Ids differ between requests
- **WHEN** a client sends two requests without an `X-Request-Id` header
- **THEN** the two responses have different `X-Request-Id` values

#### Scenario: Error response
- **WHEN** a client sends `GET /nothing-here`
- **THEN** the 404 response has an `X-Request-Id` header

### Requirement: A valid client id is reused
When a request carries an `X-Request-Id` of 1 to 128 characters, each a letter, digit, `-`, `_`, `.` or `:`, the API SHALL use that value as the request's id. Any other value SHALL be ignored and replaced with a generated id; the request itself SHALL NOT be rejected because of it.

#### Scenario: Valid id is reused
- **WHEN** a client sends `GET /health` with `X-Request-Id: abc-123`
- **THEN** the response's `X-Request-Id` is `abc-123`

#### Scenario: Too long id is replaced
- **WHEN** a client sends `GET /health` with an `X-Request-Id` of 129 characters
- **THEN** the API responds 200
- **AND** the response's `X-Request-Id` is a generated id, not the value sent

#### Scenario: Id with unsafe characters is replaced
- **WHEN** a client sends `GET /health` with `X-Request-Id: a b"c`
- **THEN** the response's `X-Request-Id` is a generated id, not the value sent

### Requirement: Log lines carry the request id
Every log line the API writes while handling a request SHALL include that request's id, the same value sent in the `X-Request-Id` response header.

#### Scenario: All lines of a request share its id
- **WHEN** a client sends `POST /posts` with `X-Request-Id: trace-1` and an invalid body
- **THEN** every log line written for that request, including the line that records the rejection, holds the id `trace-1`

#### Scenario: Server failure is traceable
- **WHEN** handling a request throws an unexpected error
- **THEN** the error-level log line holds the same id as the response's `X-Request-Id` header

### Requirement: Log format depends on the mode
In production mode the API SHALL write each log entry as one JSON object on one line to standard output. In development mode it SHALL write human-readable lines. Test mode SHALL use the production format.

#### Scenario: Production writes JSON lines
- **WHEN** the API runs with `NODE_ENV=production` and handles a request
- **THEN** every line it writes to standard output parses as a JSON object with a level, a time and a message

#### Scenario: Development writes readable lines
- **WHEN** the API runs with `NODE_ENV` unset and handles a request
- **THEN** the log lines it writes are not JSON objects

### Requirement: Credential headers never reach the logs
The values of the `Authorization`, `Cookie` and `Set-Cookie` headers SHALL NOT appear in any log line, even when code logs a request's or response's headers. The header name MAY appear with its value censored.

#### Scenario: Logged request headers are censored
- **WHEN** code logs the headers of a request sent with `Authorization: Bearer s3cret` and `Cookie: session=s3cret`
- **THEN** no log line contains `s3cret`

#### Scenario: Logged response headers are censored
- **WHEN** code logs the headers of a response that sets `Set-Cookie: session=s3cret`
- **THEN** no log line contains `s3cret`
