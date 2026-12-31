# Spec Delta

## Purpose

How the owner proves who they are to the API: one-time sign-in links sent by email, the sessions they create, and the session check that guards every owner route.

## ADDED Requirements

### Requirement: Request a sign-in link
`POST /auth/sign-in-links` with `{"email": "<address>"}` SHALL answer 202 with no body for any valid address. When the address equals `OWNER_EMAIL`, ignoring case, the API SHALL first email the owner a sign-in link; for any other address it SHALL send nothing. A missing, unknown or invalid field SHALL get the usual 400 validation problem.

#### Scenario: The owner's address
- **WHEN** a client posts `{"email": "Owner@Example.com"}` and `OWNER_EMAIL` is `owner@example.com`
- **THEN** the API answers 202, and one email to `owner@example.com` holds a link to `STUDIO_URL` followed by `/sign-in/link#` and the link's token

#### Scenario: Another address
- **WHEN** a client posts `{"email": "someone@example.com"}`
- **THEN** the API answers 202 with no body, and no email is sent

#### Scenario: Not an address
- **WHEN** a client posts `{"email": "owner"}`
- **THEN** the API answers 400 with a problem whose `errors` name `email`, and no email is sent

### Requirement: The sign-in email
The sign-in email SHALL be plain text, sent through Resend from `CONTACT_EMAIL_FROM` to `OWNER_EMAIL`, with the subject "Sign in to Mandrii Studio". It SHALL hold the link on a line of its own, say that it works once and for 15 minutes, and say that it can be ignored if the owner didn't ask for it.

#### Scenario: Email content
- **WHEN** the owner requests a link
- **THEN** Resend receives one email with that subject, sender and recipient, whose text holds the link alone on one line, "15 minutes", and that it can be ignored

#### Scenario: Resend fails
- **WHEN** Resend answers 500 or doesn't answer within 5 seconds for the owner's address
- **THEN** the API answers 503 with a problem saying the email couldn't be sent, and the link it made can't be used

### Requirement: Sign-in by email needs its configuration
Outside production, when `OWNER_EMAIL` and `STUDIO_URL` are unset, `POST /auth/sign-in-links` SHALL answer 503 with a problem saying sign-in by email is not set up, for every address, and send nothing.

#### Scenario: Not set up
- **WHEN** the API runs in development without `OWNER_EMAIL` and `STUDIO_URL` and a client posts the owner's address
- **THEN** the API answers 503 and no email is sent

### Requirement: A sign-in link works once, for 15 minutes
`POST /auth/sessions` with `{"token": "<link token>"}` SHALL, for a link that is unused and less than 15 minutes old, mark the link used and answer 201 with `{"token", "expiresAt"}`: a new session's token and when the session ends at the latest. A token that is unknown, used or expired SHALL get one and the same 400 problem, which doesn't say which of the three it was.

#### Scenario: A fresh link
- **WHEN** a client posts the token of a link made 14 minutes ago
- **THEN** the API answers 201 with a session token and an `expiresAt` 30 days from now

#### Scenario: Used twice
- **WHEN** a client posts the same link token a second time
- **THEN** the API answers 400 with the same problem as for an unknown token, and no second session exists

#### Scenario: Expired
- **WHEN** a client posts the token of a link made 15 minutes and 1 second ago
- **THEN** the API answers 400 with that problem

#### Scenario: Two at once
- **WHEN** two requests post the same fresh link token at the same moment
- **THEN** exactly one answers 201 and the other answers 400

### Requirement: Owner routes need a session
Every route under `/studio/` SHALL answer 401 with a problem+json body and `WWW-Authenticate: Bearer` unless the request carries `Authorization: Bearer <token>` naming a session that hasn't ended. A request whose token is unknown or ended SHALL get `WWW-Authenticate: Bearer error="invalid_token"`. The check SHALL run before body validation and before any data is read or changed. `/health`, the public routes and `POST /contact` SHALL need no session.

#### Scenario: No header
- **WHEN** a client sends `GET /studio/posts` without `Authorization`
- **THEN** the API answers 401 with `WWW-Authenticate: Bearer` and a problem+json body, and reads no posts

#### Scenario: Ended session
- **WHEN** a client sends `DELETE /studio/posts/{id}` with the token of a session that has ended
- **THEN** the API answers 401 with `WWW-Authenticate: Bearer error="invalid_token"`, and the post still exists

#### Scenario: Invalid body without a session
- **WHEN** a client without a session posts an invalid body to `POST /studio/posts`
- **THEN** the API answers 401, not 400

#### Scenario: Valid session
- **WHEN** a client sends `GET /studio/posts` with a valid session's token
- **THEN** the API answers 200 as before

#### Scenario: Public routes
- **WHEN** a client without a session sends `GET /posts`, `GET /health` or a valid `POST /contact`
- **THEN** each answers as before, with no 401

### Requirement: Sessions last 30 days, or 7 days without use
A session SHALL end 30 days after it was made, and earlier when 7 days pass without a request it was accepted on. Each accepted request SHALL restart the 7 days. An ended session SHALL stay ended.

#### Scenario: Used every day
- **WHEN** a session made 29 days ago was last used yesterday
- **THEN** a request with its token is accepted

#### Scenario: Past 30 days
- **WHEN** a session made 30 days and 1 second ago was last used a minute ago
- **THEN** a request with its token gets 401

#### Scenario: A week unused
- **WHEN** a session was last used 7 days and 1 second ago
- **THEN** a request with its token gets 401, and so does every later one

### Requirement: Sign out ends the session
`DELETE /auth/session` with a valid session's token SHALL end that session and answer 204. Other sessions SHALL stay valid. Without a valid session it SHALL answer 401 as the owner routes do.

#### Scenario: Sign out
- **WHEN** a client sends `DELETE /auth/session` with its token, then `GET /studio/posts` with the same token
- **THEN** the first answers 204 and the second 401

#### Scenario: Another session
- **WHEN** the owner has sessions on a laptop and a phone and signs out on the laptop
- **THEN** the phone's token is still accepted

#### Scenario: Already ended
- **WHEN** a client sends `DELETE /auth/session` with a token that has already ended
- **THEN** the API answers 401

### Requirement: Only hashes of tokens are stored
The API SHALL store a sign-in link or session token only as its SHA-256 hash, never the token itself. Tokens SHALL be 32 bytes from a cryptographically secure random source, written in base64url.

#### Scenario: What the database holds
- **WHEN** the owner signs in and the database rows for the link and the session are read
- **THEN** neither row holds the link token or the session token, and each holds the SHA-256 hash of its token

#### Scenario: Token shape
- **WHEN** the API makes a link or session token
- **THEN** it is 43 base64url characters, and a thousand tokens made in a row are all different

### Requirement: Ended links and sessions are deleted
When a sign-in link or a session is made, the API SHALL delete links more than 15 minutes old and sessions that have ended.

#### Scenario: Cleared on the next sign-in
- **WHEN** a link expired yesterday and a session ended last week, and the owner requests a new link
- **THEN** neither the old link nor the old session is in the database afterwards

### Requirement: Sign-in requests are rate limited
`POST /auth/sign-in-links` SHALL accept at most 5 requests and `POST /auth/sessions` at most 10 requests per 15 minutes, counted together for all clients. A request over the limit SHALL get 429 with a problem+json body and `Retry-After` in seconds, and SHALL send no email and make no session.

#### Scenario: Sixth link request
- **WHEN** a sixth `POST /auth/sign-in-links` arrives within 15 minutes of the first
- **THEN** the API answers 429 with `Retry-After`, and no sixth email is sent

#### Scenario: Eleventh link use
- **WHEN** an eleventh `POST /auth/sessions` arrives within 15 minutes, with a fresh link token
- **THEN** the API answers 429 and the link stays unused
