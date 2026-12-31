# Spec Delta

## MODIFIED Requirements

### Requirement: Each operation is identified and described
Every operation SHALL have an `operationId` unique in the document, exactly one tag out of `public`, `studio`, `auth`, `contact` and `health`, a `summary`, and a `description` on every response that is not the generator's default text. Every `studio` operation's description SHALL say it is intended for owner use and needs the owner's session. `npm test` SHALL fail when any of these is missing.

#### Scenario: Complete operation
- **WHEN** a client reads `GET /posts/{slug}` in the document
- **THEN** it has an `operationId`, the tag `public`, a `summary`, and a `description` on each response

#### Scenario: Owner route
- **WHEN** a client reads `DELETE /studio/posts/{id}` in the document
- **THEN** it has the tag `studio`, and its description says it is intended for owner use and needs the owner's session

#### Scenario: Sign-in routes
- **WHEN** a client reads `POST /auth/sign-in-links`, `POST /auth/sessions` and `DELETE /auth/session` in the document
- **THEN** each has the tag `auth`

#### Scenario: Missing operationId
- **WHEN** a route is registered without an `operationId`
- **THEN** `npm test` fails and names the route

#### Scenario: Duplicate operationId
- **WHEN** two routes use the same `operationId`
- **THEN** `npm test` fails and names both routes

## REMOVED Requirements

### Requirement: The contract declares no authentication yet
**Reason**: Owner login exists now; the owner routes need a session.
**Migration**: Replaced by "Owner routes declare bearer authentication". Clients of `/studio/*` send `Authorization: Bearer <session token>`.

## ADDED Requirements

### Requirement: Owner routes declare bearer authentication
The document SHALL define one security scheme, `ownerSession`, of type `http` with scheme `bearer`. Every `studio` operation and `DELETE /auth/session` SHALL declare it and document 401 as problem+json with a `WWW-Authenticate` header. No other operation SHALL declare security. `npm test` SHALL fail when a `studio` operation lacks the scheme or the 401, or another operation declares one.

#### Scenario: Owner route
- **WHEN** a client reads `GET /studio/posts` in the document
- **THEN** it declares `ownerSession` and documents 401 as problem+json with `WWW-Authenticate`

#### Scenario: Public route
- **WHEN** a client reads `GET /posts`, `POST /auth/sign-in-links` and `POST /auth/sessions` in the document
- **THEN** none declares security

#### Scenario: Security on a public route
- **WHEN** `GET /posts` is registered with the security requirement
- **THEN** `npm test` fails and names the route

#### Scenario: Owner route without the scheme
- **WHEN** a `studio` route is registered without the security requirement
- **THEN** `npm test` fails and names the route

### Requirement: Sign-in errors are documented
`POST /auth/sign-in-links` SHALL document 400, 413, 415, 429 with `Retry-After`, and 503. `POST /auth/sessions` SHALL document 201 with `Cache-Control`, 400, 413 and 415. Each error SHALL be problem+json with the shared `Problem` schema.

#### Scenario: Link request
- **WHEN** a client reads `POST /auth/sign-in-links` in the document
- **THEN** it documents 202 with no content, and 400, 413, 415, 429 and 503 as problem+json

#### Scenario: Link request without its limit
- **WHEN** `POST /auth/sign-in-links` is registered without its 429 response
- **THEN** `npm test` fails and names the route
