# Spec Delta

## Purpose

Lets any visitor send the owner a message through the API, while keeping out automated spam before a message is stored.

## ADDED Requirements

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
- **WHEN** a client sends `POST /contact` with a field other than `name`, `email`, `message`, `turnstileToken` and `website`
- **THEN** the API responds 400 with a problem+json body naming it
- **AND** no message is stored

### Requirement: Contact field rules
`name` SHALL be 1 to 100 characters with a visible one. `email` SHALL be at most 254 characters of the form local-part `@` domain, with no whitespace and a dot in the domain. `message` SHALL be 1 to 5000 characters with a visible one. `turnstileToken` SHALL be 1 to 2048 characters. No field SHALL contain the NUL character (U+0000).

#### Scenario: Invalid fields
- **WHEN** a client sends `name` "   ", `email` "ann@example" or "ann example.com", or a `message` of 5001 characters
- **THEN** the API responds 400 with a problem+json body naming each invalid field
- **AND** no message is stored

#### Scenario: NUL character
- **WHEN** a client sends a `message` containing U+0000
- **THEN** the API responds 400 with a problem+json body naming `message`

#### Scenario: Longest valid values
- **WHEN** a client sends a 100-character name, a 254-character email and a 5000-character message
- **THEN** the API responds 202

### Requirement: Honeypot field
The body MAY carry a `website` field, which the web form hides from people. When `website` is a non-empty string, the API SHALL respond 202 with no body, as for a stored message, and SHALL store nothing and notify no one. The Turnstile check SHALL NOT run for such a request.

#### Scenario: Honeypot filled
- **WHEN** a client sends a valid message with `website` "http://spam.example"
- **THEN** the API responds 202
- **AND** no message is stored and no notification is sent

#### Scenario: Honeypot empty
- **WHEN** a client sends a valid message with `website` ""
- **THEN** the message is stored as usual

### Requirement: Human check with Turnstile
Before storing a message, the API SHALL verify `turnstileToken` with Cloudflare Turnstile, passing the client address. A token Cloudflare rejects SHALL get 400 with a problem+json body naming `turnstileToken`. When Cloudflare doesn't answer within 5 seconds or answers with an error, the API SHALL respond 503 with a problem+json body. In both cases no message SHALL be stored.

#### Scenario: Token rejected
- **WHEN** Cloudflare reports the token as invalid, expired or already used
- **THEN** the API responds 400 naming `turnstileToken`
- **AND** no message is stored

#### Scenario: Cloudflare unreachable
- **WHEN** Cloudflare's verification doesn't answer within 5 seconds, or answers 500
- **THEN** the API responds 503 with a problem+json body within about 6 seconds
- **AND** no message is stored

#### Scenario: Invalid body is not verified
- **WHEN** a client sends a body that fails the field rules
- **THEN** the API responds 400 without calling Cloudflare

### Requirement: Rate limit per client
`POST /contact` SHALL accept at most 5 requests per client address in any 15-minute window. Further requests SHALL get 429 with a problem+json body and a `Retry-After` header, and SHALL NOT be stored or verified. Other routes SHALL NOT be limited.

#### Scenario: Sixth request
- **WHEN** one client address sends six `POST /contact` requests within 15 minutes
- **THEN** the first five are handled as usual
- **AND** the sixth gets 429 problem+json with a `Retry-After` header, and nothing is stored for it

#### Scenario: Another client
- **WHEN** one client address has used its five requests and another address sends a request
- **THEN** that request is handled as usual

#### Scenario: Other routes
- **WHEN** a client address has used its five contact requests and sends `GET /posts`
- **THEN** the API responds 200

#### Scenario: Window passes
- **WHEN** 15 minutes have passed since a client's first of five requests
- **THEN** that client can send again
