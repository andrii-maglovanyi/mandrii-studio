# api-logging Specification

## Purpose

Makes the API's logs usable for finding out what happened to a request: one id ties a request's log lines together and can follow it across services, the format suits each mode, and credentials never reach the logs.

## Requirements

### Requirement: Every response has a request id
The API SHALL send an `X-Request-Id` header on every response it builds, including errors, 404s and the 503 sent during shutdown. Responses Node's HTTP parser sends before a request exists (malformed HTTP, oversized headers) are outside the API's control and carry no id. When the request carries no valid `X-Request-Id`, the API SHALL generate a new id that is unique per request.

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
When a request carries an `X-Request-Id` of 1 to 200 characters, each an ASCII letter, digit or one of `- _ . : + / = @`, the API SHALL use that value as the request's id. Any other value SHALL be replaced with a generated id; the request itself SHALL NOT be rejected because of it.

#### Scenario: Valid id is reused
- **WHEN** a client sends `GET /health` with `X-Request-Id: abc-123`
- **THEN** the response's `X-Request-Id` is `abc-123`

#### Scenario: Base64-style id is reused
- **WHEN** a client sends `GET /health` with `X-Request-Id: aGVsbG8+d29ybGQ/IQ==`
- **THEN** the response's `X-Request-Id` is `aGVsbG8+d29ybGQ/IQ==`

#### Scenario: Too long id is replaced
- **WHEN** a client sends `GET /health` with an `X-Request-Id` of 201 characters
- **THEN** the API responds 200
- **AND** the response's `X-Request-Id` is a generated id, not the value sent

#### Scenario: Id with unsafe characters is replaced
- **WHEN** a client sends `GET /health` with `X-Request-Id: a b"c`
- **THEN** the response's `X-Request-Id` is a generated id, not the value sent

### Requirement: A replaced client id is logged
An empty `X-Request-Id` SHALL count as absent. When the API replaces a client's `X-Request-Id`, it SHALL write one info-level log line, carrying the new id, that holds the value the client sent, cut to its first 200 characters. It SHALL NOT log it at warning level or above, because the cause is the client, not the service.

#### Scenario: Original value can be found
- **WHEN** a client sends `GET /health` with `X-Request-Id: a b"c`
- **THEN** one info-level log line holds the new id and the original value `a b"c`
- **AND** no line is written at warning level or above

#### Scenario: Huge value is cut
- **WHEN** a client sends an `X-Request-Id` of 5000 characters
- **THEN** that log line holds only the first 200 of them

#### Scenario: Valid id is not logged as replaced
- **WHEN** a client sends `GET /health` with `X-Request-Id: abc-123`
- **THEN** no line about a replaced id is written

### Requirement: Log lines carry the request id
Every log line the API writes while handling a request SHALL include that request's id in a `requestId` field, the same value sent in the `X-Request-Id` response header and in error bodies.

#### Scenario: All lines of a request share its id
- **WHEN** a client sends `POST /studio/posts` with `X-Request-Id: trace-1` and an invalid body
- **THEN** every log line written for that request, including the line that records the rejection, has `requestId` `trace-1`

#### Scenario: Server failure is traceable
- **WHEN** handling a request throws an unexpected error
- **THEN** the error-level log line holds the same id as the response's `X-Request-Id` header

### Requirement: The log level is set by LOG_LEVEL
`LOG_LEVEL` SHALL accept `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`, in any letter case, and SHALL default to `info` in every mode. The API SHALL write only entries at or above that level. Any other value SHALL stop startup like any invalid variable.

#### Scenario: Default level
- **WHEN** the API runs with `LOG_LEVEL` unset and handles a request
- **THEN** it writes info-level lines and no debug-level lines

#### Scenario: Quieter level
- **WHEN** the API runs with `LOG_LEVEL=warn` and handles a successful request
- **THEN** it writes no log line for that request

#### Scenario: Unknown level
- **WHEN** the API is started with `LOG_LEVEL=verbose`
- **THEN** the process exits with code 1 and standard error names `LOG_LEVEL` and the allowed values

### Requirement: Log format depends on the mode
In production mode the API SHALL write each log entry as one JSON object on one line to standard output. In development mode it SHALL write human-readable lines. Test mode SHALL use the production format.

#### Scenario: Production writes JSON lines
- **WHEN** the API runs with `NODE_ENV=production` and handles a request
- **THEN** every line it writes to standard output parses as a JSON object with a level, a time and a message

#### Scenario: Development writes readable lines
- **WHEN** the API runs with `NODE_ENV` unset and handles a request
- **THEN** the log lines it writes are not JSON objects

### Requirement: Logged URLs leave out the query string
Log lines SHALL record a request's path without its query string, because query strings can hold tokens and personal data.

#### Scenario: Token in the query string
- **WHEN** a client sends `GET /posts?token=SECRET123`
- **THEN** no log line contains `SECRET123`
- **AND** the line recording the incoming request holds the path `/posts`

### Requirement: Client errors are logged briefly
A 4xx caused by the request, including an unknown route and a malformed URL, SHALL be logged as one info-level line holding the status, the path, the error code when there is one and, for invalid input, the number of invalid fields. It SHALL NOT hold a stack trace or the full list of invalid fields, so the line's size doesn't grow with the request.

#### Scenario: Invalid body
- **WHEN** a client sends `POST /studio/posts` with an empty JSON object
- **THEN** one info-level line holds status 400, path `/studio/posts` and 1 invalid field (`body`; `title` and `slug` may be left out)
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

### Requirement: Credential headers never reach the logs
The values of the `Authorization`, `Cookie` and `Set-Cookie` headers SHALL NOT appear in a log line when code logs a request's or response's headers in the shape Fastify gives them (lower-case names) under a `headers` key, at the top level or one level down. The header name MAY appear with its value censored. Other shapes, such as an outbound client's headers, need their own sanitising.

#### Scenario: Logged request headers are censored
- **WHEN** code logs the headers of a request sent with `Authorization: Bearer s3cret` and `Cookie: session=s3cret`
- **THEN** no log line contains `s3cret`

#### Scenario: Logged response headers are censored
- **WHEN** code logs the headers of a response that sets `Set-Cookie: session=s3cret`
- **THEN** no log line contains `s3cret`

### Requirement: Database error details never reach the logs
When a database error is logged, the log entry SHALL keep the error message, the Postgres error code and the constraint name, and SHALL NOT contain the detail Postgres adds about the rows involved, because it can hold stored values such as email addresses.

#### Scenario: Check violation during a request
- **WHEN** handling a request fails because the database rejects a row holding "ann@example.com"
- **THEN** the error-level log entry holds the error code and the constraint name
- **AND** no log entry contains "ann@example.com"

#### Scenario: Unique violation mapped to 409
- **WHEN** a client creates a post with a slug another post already uses
- **THEN** no log entry contains the database's detail text, such as `Key (slug)=`

### Requirement: Contact details never reach the logs
No log line SHALL contain a contact message's name, email address or message text, or the Turnstile token. That covers the lines written for a rejected request, a failed notification and a failed database write.

#### Scenario: Rejected contact request
- **WHEN** a client sends `POST /contact` with name "Secret Name", email "secret@example.com" and a 5001-character message
- **THEN** the API responds 400 and no log line contains "Secret Name" or "secret@example.com"

#### Scenario: Failed notification
- **WHEN** a message from "secret@example.com" is stored and Resend answers 500 with a body that repeats the address
- **THEN** the warn line has the service and the outcome, and no log line contains "secret@example.com"

### Requirement: Outbound calls never log secrets or raw errors
Calls to Turnstile, Resend and Telegram SHALL log only the service, the outcome and, for Turnstile, Cloudflare's error codes. No log line SHALL contain a request URL, a header, a response body or a raw error from such a call, because the Telegram bot token is part of its URL and the Resend key is in a header.

#### Scenario: Network failure to Telegram
- **WHEN** the Telegram request fails at the network level
- **THEN** the warn line has service `telegram` and outcome `network`, and no log line contains the bot token or the request URL

#### Scenario: Resend rejects the key
- **WHEN** Resend answers 401
- **THEN** the warn line has service `email` and outcome `http-401`, and no log line contains the API key

### Requirement: Sign-in secrets never reach the logs
No log line SHALL contain a sign-in link, a link token, a session token or the address sent to `POST /auth/sign-in-links`. That covers rejected requests, a failed sign-in email and a refused session.

#### Scenario: Link requested and used
- **WHEN** the owner requests a link, signs in with it and makes a studio request
- **THEN** no log line contains the link token, the session token or the owner's address

#### Scenario: Failed sign-in email
- **WHEN** Resend answers 500 to a sign-in email
- **THEN** the warn line has service `email` and the outcome, and no log line contains the link or the address

#### Scenario: Refused token
- **WHEN** a client sends `GET /studio/posts` with an unknown bearer token
- **THEN** no log line contains that token
