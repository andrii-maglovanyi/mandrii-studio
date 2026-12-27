# contact-form Specification

## Purpose

Lets any visitor send the owner a message through the API, while keeping out automated spam before a message is stored.

## Requirements

### Requirement: Send a message
`POST /contact` with a JSON body holding `name`, `email`, `message` and `turnstileToken` SHALL store the message and respond 202 with no body. The message SHALL be stored exactly as sent, including any Markdown, line breaks and the email's letter case.

#### Scenario: Valid message
- **WHEN** a client sends `POST /contact` with `name` "Ann", `email` "Ann@Example.com", `message` "Hello **there**" and a valid token
- **THEN** the API responds 202 with no body
- **AND** one message is stored with exactly those values

#### Scenario: Required field missing
- **WHEN** a client sends `POST /contact` without `name`, `email`, `message` or `turnstileToken`
- **THEN** the API responds 400 with a problem+json body naming each missing field
- **AND** no message is stored

#### Scenario: Unknown field
- **WHEN** a client sends `POST /contact` with a field other than `name`, `email`, `message`, `turnstileToken` and `referenceCode`
- **THEN** the API responds 400 with a problem+json body naming it
- **AND** no message is stored

### Requirement: Contact field rules
`name` SHALL be 1 to 100 characters with at least one non-whitespace character. `message` SHALL be 1 to 5000 characters with at least one non-whitespace character. `turnstileToken` SHALL be 1 to 2048 characters. No field SHALL contain the NUL character (U+0000). `email` SHALL follow the email rule below.

#### Scenario: Invalid fields
- **WHEN** a client sends `name` "   " or a `message` of 5001 characters
- **THEN** the API responds 400 with a problem+json body naming each invalid field
- **AND** no message is stored

#### Scenario: NUL character
- **WHEN** a client sends a `message` containing U+0000
- **THEN** the API responds 400 with a problem+json body naming `message`

#### Scenario: Longest valid values
- **WHEN** a client sends a 100-character name, a 254-character email and a 5000-character message
- **THEN** the API responds 202

### Requirement: Email rule
`email` SHALL be at most 254 characters and match the address form browsers accept for `<input type="email">`, with two additions: the domain SHALL have at least one dot, and the part before `@` SHALL NOT start or end with a dot or hold two dots in a row. Only ASCII letters and digits, the characters ``.!#$%&'*+/=?^_`{|}~-`` before the `@`, and letters, digits, hyphens and dots after it SHALL be allowed.

#### Scenario: Accepted addresses
- **WHEN** a client sends `email` "Ann@Example.com", "ann.lee+news@mail.example.co.uk" or "o'brien@example.ie"
- **THEN** the email is accepted

#### Scenario: Rejected addresses
- **WHEN** a client sends `email` "ann@example", "ann@@example.com", "a@b@example.com", "ann,bob@example.com", "ann;bob@example.com", "Ann <ann@example.com>", "ann @example.com", "ann@example.com\r\nBcc: x@example.com", ".ann@example.com", "ann.@example.com", "an..n@example.com" or "ann@-example.com"
- **THEN** the API responds 400 with a problem+json body naming `email`
- **AND** no message is stored

### Requirement: Honeypot field
The body MAY carry a `referenceCode` field, a string of at most 200 characters, which the web form hides from people. When `referenceCode` is non-empty, the API SHALL respond 202 with no body, as for a stored message, and SHALL store nothing and notify no one. The Turnstile check SHALL NOT run for such a request.

#### Scenario: Honeypot filled
- **WHEN** a client sends a valid message with `referenceCode` "X-1234"
- **THEN** the API responds 202
- **AND** no message is stored and no notification is sent

#### Scenario: Honeypot empty
- **WHEN** a client sends a valid message with `referenceCode` ""
- **THEN** the message is stored as usual

#### Scenario: Honeypot of the wrong type
- **WHEN** a client sends `referenceCode` as a number, or as a string of 201 characters
- **THEN** the API responds 400 with a problem+json body naming `referenceCode`

### Requirement: Human check with Turnstile
Before storing a message, the API SHALL verify `turnstileToken` with Cloudflare Turnstile, passing the client address. When Cloudflare reports a problem with the token itself (missing, invalid, expired or already used), the API SHALL respond 400 with a problem+json body naming `turnstileToken`. In every other failure the API SHALL respond 503 (see "Turnstile can't check"). No message SHALL be stored unless the token passed.

#### Scenario: Token rejected
- **WHEN** Cloudflare answers `success: false` with `invalid-input-response`, `timeout-or-duplicate` or `missing-input-response`
- **THEN** the API responds 400 naming `turnstileToken`
- **AND** no message is stored

#### Scenario: Invalid body is not verified
- **WHEN** a client sends a body that fails the field rules
- **THEN** the API responds 400 without calling Cloudflare

### Requirement: Turnstile can't check
When the check can't be done, the API SHALL respond 503 with a problem+json body and store nothing. That covers no answer within the timeout (5 seconds), a non-2xx answer, an answer that isn't JSON with a boolean `success`, and a problem on the API's side: a missing or wrong secret, a malformed request or Cloudflare's internal error.

#### Scenario: Wrong secret
- **WHEN** Cloudflare answers `success: false` with `invalid-input-secret`, `missing-input-secret`, `bad-request` or `internal-error`
- **THEN** the API responds 503 with a problem+json body and logs an error line with those codes
- **AND** no message is stored

#### Scenario: Cloudflare unreachable or garbled
- **WHEN** Cloudflare's verification doesn't answer within the timeout, answers 500, or answers 200 with a body that isn't JSON or has no boolean `success`
- **THEN** the API responds 503 with a problem+json body
- **AND** no message is stored

### Requirement: Rate limit per client
`POST /contact` SHALL accept at most 5 requests per client address in a 15-minute window that starts with the client's first counted request. Further requests in that window SHALL get 429 with a problem+json body and a `Retry-After` header, and SHALL NOT be stored or verified. Other routes SHALL NOT be limited.

#### Scenario: Sixth request
- **WHEN** one client address sends six `POST /contact` requests within its window
- **THEN** the first five are handled as usual
- **AND** the sixth gets 429 problem+json with a `Retry-After` header, and nothing is stored for it

#### Scenario: Another client
- **WHEN** one client address has used its five requests and another address sends a request
- **THEN** that request is handled as usual

#### Scenario: Other routes
- **WHEN** a client address has used its five contact requests and sends `GET /posts`
- **THEN** the API responds 200

#### Scenario: Window passes
- **WHEN** the window that started with a client's first request has ended
- **THEN** that client can send again
