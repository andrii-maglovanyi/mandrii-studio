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
