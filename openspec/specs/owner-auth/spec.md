# owner-auth Specification

## Purpose

How the owner proves who they are to the API: one-time sign-in links sent by email, the sessions they create, and the session check that guards every owner route.

## Requirements

### Requirement: Request a sign-in link
`POST /auth/sign-in-links` with `{"email": "<address>"}` (at most 254 characters) SHALL normally answer 202 with no body for a valid address, except for the configuration, delivery and rate-limit failures below. When the address equals `OWNER_EMAIL`, ignoring case, the API SHALL first email the owner a sign-in link; for any other address it SHALL send nothing. A missing, unknown or invalid field SHALL get the usual 400 validation problem, and a body over 1 KiB 413.

#### Scenario: The owner's address
- **WHEN** a client posts `{"email": "Owner@Example.com"}` and `OWNER_EMAIL` is `owner@example.com`
- **THEN** the API answers 202, and one email to `owner@example.com` holds a link to `STUDIO_URL` followed by `/sign-in/link#` and the link's token

#### Scenario: Another address
- **WHEN** a client posts `{"email": "someone@example.com"}`
- **THEN** the API answers 202 with no body, and no email is sent

#### Scenario: Not an address
- **WHEN** a client posts `{"email": "owner"}`, or an address of 255 characters
- **THEN** the API answers 400 with a problem whose `errors` name `email`, and no email is sent

#### Scenario: A cross-site form post
- **WHEN** a page on another site posts the owner's address to the route as `text/plain`
- **THEN** the API answers 4xx and sends no email

### Requirement: A new link replaces earlier ones
Making a sign-in link SHALL end every earlier link that hasn't been used, so at most one link works at a time, also when two are made at the same moment.

#### Scenario: Two requests
- **WHEN** the owner requests a link, then another, and uses the first
- **THEN** the API answers 400 for the first link, and the second still works

#### Scenario: Two requests at once
- **WHEN** two links for the owner are made at the same moment
- **THEN** exactly one of them can be used

### Requirement: The sign-in email
The sign-in email SHALL be plain text, sent through Resend from `CONTACT_EMAIL_FROM` to `OWNER_EMAIL`, with the subject "Sign in to Mandrii Studio". It SHALL hold the link on a line of its own, say that it works once and for 15 minutes, and say that it can be ignored if the owner didn't ask for it.

#### Scenario: Email content
- **WHEN** the owner requests a link
- **THEN** Resend receives one email with that subject, sender and recipient, whose text holds the link alone on one line, "15 minutes", and that it can be ignored

#### Scenario: Resend fails
- **WHEN** Resend answers 500 or doesn't answer within 5 seconds for the owner's address
- **THEN** the API answers 503 with a problem saying the email couldn't be sent, and the link it made can't be used

### Requirement: Sign-in by email needs its configuration
Outside production, when `OWNER_EMAIL` and `STUDIO_URL` are unset, `POST /auth/sign-in-links` SHALL answer 503 with a problem saying sign-in by email is not set up, for every valid address, and send nothing.

#### Scenario: Not set up
- **WHEN** the API runs in development without `OWNER_EMAIL` and `STUDIO_URL` and a client posts the owner's address
- **THEN** the API answers 503 and no email is sent

### Requirement: A sign-in link works once, for 15 minutes
`POST /auth/sessions` with `{"token": "<link token>"}` SHALL, for a link that is unused and less than 15 minutes old, mark the link used and answer 201 with `{"token", "expiresAt"}`, a new session's token and when it ends at the latest, and `Cache-Control: no-store`. A well-formed token that is unknown, used or expired SHALL get one and the same 400 problem, which doesn't say which. A token that isn't 43 base64url characters SHALL get the usual 400 validation problem.

#### Scenario: The new session works
- **WHEN** a client posts a fresh link token and then sends `GET /studio/posts` with the session token it got
- **THEN** the second request answers 200

#### Scenario: Just inside the limit
- **WHEN** a client posts the token of a link made 14 minutes and 59 seconds ago
- **THEN** the API answers 201 with a session token, an `expiresAt` 30 days from now and `Cache-Control: no-store`

#### Scenario: Exactly 15 minutes
- **WHEN** a client posts the token of a link made exactly 15 minutes ago
- **THEN** the API answers 400 with the same problem as for an unknown token

#### Scenario: Used twice
- **WHEN** a client posts the same link token a second time
- **THEN** the API answers 400 with that problem, and no second session exists

#### Scenario: Two at once
- **WHEN** two requests post the same fresh link token at the same moment
- **THEN** exactly one answers 201 and the other answers 400

#### Scenario: Malformed token
- **WHEN** a client posts a token of 42 characters, or one with `+`
- **THEN** the API answers 400 with `errors` naming `token`

### Requirement: Owner routes need a session
Every route under `/studio/` SHALL answer 401 with a problem+json body and `WWW-Authenticate: Bearer` unless the request carries `Authorization: Bearer <token>` naming a session that hasn't ended. A malformed header SHALL count as none. A well-formed token that is unknown or ended SHALL get `WWW-Authenticate: Bearer error="invalid_token"`. The check SHALL run before body validation and before any data is read or changed. `/health`, the public routes and `POST /contact` SHALL need no session.

#### Scenario: No header
- **WHEN** a client sends `GET /studio/posts` without `Authorization`
- **THEN** the API answers 401 with `WWW-Authenticate: Bearer` and a problem+json body, and reads no posts

#### Scenario: Malformed header
- **WHEN** a client sends `Authorization: Basic abc`, or `Bearer` with a 42-character token
- **THEN** the API answers 401 with `WWW-Authenticate: Bearer`

#### Scenario: Ended session
- **WHEN** a client sends `DELETE /studio/posts/{id}` with the token of a session that has ended
- **THEN** the API answers 401 with `WWW-Authenticate: Bearer error="invalid_token"`, and the post still exists

#### Scenario: Invalid body without a session
- **WHEN** a client without a session posts an invalid body to `POST /studio/posts`
- **THEN** the API answers 401, not 400

#### Scenario: Valid session
- **WHEN** a client sends `GET /studio/posts` with a valid session's token, in any case of `Bearer`
- **THEN** the API answers 200 as before

#### Scenario: Public routes
- **WHEN** a client without a session sends `GET /posts`, `GET /health` or a valid `POST /contact`
- **THEN** each answers as before, with no 401

### Requirement: A failed session check is a server error
When the session check can't reach the database or the database fails, the API SHALL answer 500 or 503 as for any other database failure, never 401.

#### Scenario: Database down
- **WHEN** the database fails during the session check of `GET /studio/posts`
- **THEN** the API answers with a 5xx problem, not 401

### Requirement: Sessions last 30 days, or 7 days without use
A session SHALL end 30 days after it was made, and earlier when 7 days pass without a request it was accepted on. Each accepted request SHALL restart the 7 days. An ended session SHALL stay ended.

#### Scenario: Just inside both limits
- **WHEN** a session made 29 days, 23 hours, 59 minutes and 59 seconds ago was last used 6 days, 23 hours, 59 minutes and 59 seconds ago
- **THEN** a request with its token is accepted

#### Scenario: Exactly 30 days
- **WHEN** a session made exactly 30 days ago was last used a minute ago
- **THEN** a request with its token gets 401

#### Scenario: Exactly a week unused
- **WHEN** a session was last used exactly 7 days ago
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
Making a sign-in link SHALL delete links that have expired or been used. Making a session SHALL delete sessions that have ended. Links and sessions still valid SHALL be kept.

#### Scenario: Old links cleared on the next request
- **WHEN** a link expired yesterday and the owner requests a new link
- **THEN** the old link is no longer in the database

#### Scenario: Old sessions cleared on the next sign-in
- **WHEN** a session ended last week and the owner signs in with a new link
- **THEN** the old session is no longer in the database

#### Scenario: Live rows kept
- **WHEN** the owner has a session on the phone and signs in on the laptop
- **THEN** the phone's session is still in the database and still accepted

### Requirement: Sign-in emails are rate limited
`POST /auth/sign-in-links` SHALL accept at most 5 requests for the owner's address per 15 minutes, whoever sends them. Requests for other addresses SHALL NOT count. A request over the limit SHALL get 429 with a problem+json body, the code `SIGN_IN_RATE_LIMITED` and `Retry-After` in seconds, and SHALL send no email. No answer below the limit SHALL carry rate-limit headers.

#### Scenario: Sixth request for the owner
- **WHEN** a sixth request for the owner's address arrives within 15 minutes of the first
- **THEN** the API answers 429 with `Retry-After`, and no sixth email is sent

#### Scenario: The window ends
- **WHEN** the limit was reached and the window has passed
- **THEN** the next request for the owner's address answers 202 and sends the email

#### Scenario: Other addresses don't use the quota
- **WHEN** ten requests for other addresses arrive, then one for the owner's
- **THEN** all eleven answer 202 with the same headers apart from date and request id, and the owner gets the email

### Requirement: The owner's address isn't secret
The same 202 for every address SHALL be the only answer that hides whether an address is the owner's. A slower answer for the owner's address, a 503 when its email fails and a 429 when its quota is used SHALL be allowed, because the address appears on every email the owner sends.

#### Scenario: Outage
- **WHEN** Resend is down and a client requests links for the owner's and another address
- **THEN** the owner's request answers 503 and the other 202
