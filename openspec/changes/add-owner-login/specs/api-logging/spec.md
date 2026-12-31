# Spec Delta

## ADDED Requirements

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
