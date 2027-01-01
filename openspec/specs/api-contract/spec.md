# api-contract Specification

## Purpose

Gives the API one OpenAPI document that other services and the web site build against, generated from the routes themselves and checked by the tests so it can't drift from what the API does.

## Requirements

### Requirement: The contract file describes every route
The repository SHALL hold `api/openapi.yaml`, an OpenAPI 3.1 document listing every route the API serves, each once, by method and path, with path parameters written as `{name}`. Routes Fastify adds on its own (HEAD for each GET) SHALL NOT be listed. The document SHALL list no route the API doesn't serve.

#### Scenario: Public and owner routes
- **WHEN** a client reads `api/openapi.yaml`
- **THEN** it lists `GET /posts/{slug}`, `PATCH /studio/posts/{id}`, `POST /contact` and `GET /health`, each once

#### Scenario: Exactly the served operations
- **WHEN** a client lists the method and path of every operation in `api/openapi.yaml`
- **THEN** the list is exactly `GET /health`, `GET /posts`, `GET /posts/{slug}`, `GET /tags`, `GET /tags/{slug}/posts`, `GET /studio/posts`, `GET /studio/posts/counts`, `POST /studio/posts`, `GET /studio/posts/{id}`, `PATCH /studio/posts/{id}`, `DELETE /studio/posts/{id}`, `PUT /studio/posts/{id}/publication`, `DELETE /studio/posts/{id}/publication`, `PUT /studio/posts/{id}/tags`, `POST /contact`, `POST /auth/sign-in-links`, `POST /auth/sessions` and `DELETE /auth/session`

#### Scenario: No HEAD routes
- **WHEN** a client reads `api/openapi.yaml`
- **THEN** no operation uses the method HEAD

#### Scenario: Route without a document entry
- **WHEN** a route is added to the API and `api/openapi.yaml` isn't regenerated
- **THEN** `npm test` fails

### Requirement: The committed contract equals the generated one
`npm run openapi -w api` SHALL write `api/openapi.yaml` from the current routes and schemas, with the same bytes on every run. `npm test` SHALL fail when the committed file differs from what the command would write, and the failure SHALL name the command.

#### Scenario: Up to date
- **WHEN** `api/openapi.yaml` was written by `npm run openapi -w api` from the current code
- **THEN** the contract check in `npm test` passes

#### Scenario: Schema changed without regenerating
- **WHEN** a response schema gains a field and `api/openapi.yaml` isn't regenerated
- **THEN** `npm test` fails with a message that names `npm run openapi -w api`

#### Scenario: Same output twice
- **WHEN** `npm run openapi -w api` runs twice with no code change in between
- **THEN** the second run leaves `api/openapi.yaml` unchanged

### Requirement: The contract is valid OpenAPI 3.1
The document SHALL declare `openapi: 3.1.0` and validate against the OpenAPI 3.1 schema, including every `$ref` resolving to a component in the document. `npm test` SHALL fail when it doesn't.

#### Scenario: Valid document
- **WHEN** the contract check validates the generated document
- **THEN** it reports no errors

#### Scenario: Invalid document
- **WHEN** the document holds a response without a `description`, or a `$ref` to a component that doesn't exist
- **THEN** the validity check fails and names the problem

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

### Requirement: Success responses are the ones the API sends
Every operation SHALL document the success status its route sends, with the response body schema, or with no content when the route sends no body. `npm test` SHALL fail when an operation documents no 2xx response.

#### Scenario: Created post
- **WHEN** a client reads `POST /studio/posts` in the document
- **THEN** it documents 201 with the post schema and a `Location` header

#### Scenario: Bodyless success
- **WHEN** a client reads `DELETE /studio/posts/{id}`, `DELETE /studio/posts/{id}/publication` and `POST /contact` in the document
- **THEN** they document 204, 204 and 202, each with no content, and none of them documents 200

#### Scenario: Route without a success response
- **WHEN** a route is registered with no 2xx response schema
- **THEN** `npm test` fails and names the route

### Requirement: Error responses are documented as problem+json
Every operation SHALL document a `default` response and explicit responses for the 4xx codes its route decides or that a client sending the documented request can get, each as `application/problem+json` with the one shared `Problem` schema (the members of "Errors use problem+json", `requestId`, and optional `errors`). `npm test` SHALL fail when an operation has no `default` response.

#### Scenario: Request bodies
- **WHEN** a client reads `POST /studio/posts`, `PATCH /studio/posts/{id}`, `PUT /studio/posts/{id}/tags` and `POST /contact` in the document
- **THEN** each documents 400, 413 and 415 as problem+json

#### Scenario: Lookups and conflicts
- **WHEN** a client reads the document
- **THEN** every operation with an `{id}` path parameter documents 404, `GET /posts/{slug}` and `GET /tags/{slug}/posts` document 404, and `POST /studio/posts`, `PATCH /studio/posts/{id}` and `PUT /studio/posts/{id}/tags` document 409

#### Scenario: Paged lists
- **WHEN** a client reads `GET /posts`, `GET /tags/{slug}/posts` and `GET /studio/posts` in the document
- **THEN** each documents 400 for bad paging input, and `GET /studio/posts` also for bad filter, search and sort values

#### Scenario: Post counts
- **WHEN** a client reads `GET /studio/posts/counts` in the document
- **THEN** it documents 400 for a bad `tag` or `q` and for a parameter it doesn't take

#### Scenario: Contact form
- **WHEN** a client reads `POST /contact` in the document
- **THEN** it documents 429 with a `Retry-After` header and 503

#### Scenario: Operation without a default response
- **WHEN** a route declares no `default` error response
- **THEN** `npm test` fails and names the route

### Requirement: Documented error bodies match the ones sent
Problem bodies SHALL keep exactly the members and values they had before the error responses were documented, for route-decided errors, validation errors with `errors`, and server errors.

#### Scenario: Unknown post
- **WHEN** a client sends `GET /posts/nothing`
- **THEN** the API responds 404 with `type`, `title`, `status`, `detail`, `instance` and `requestId`, as before

#### Scenario: Validation error
- **WHEN** a client sends `POST /studio/posts` with the slug "Bad Slug"
- **THEN** the 400 body still holds an `errors` entry for `slug`

#### Scenario: Server failure
- **WHEN** handling `GET /posts` throws an unexpected error
- **THEN** the API responds 500 with a problem+json body, as before

### Requirement: Shared bodies are named components
These schemas SHALL each appear once under `components.schemas`, under these names, and be referenced with `$ref` everywhere they are used, including inside other components: `Post`, `StudioPostSummary`, `StudioPostPage`, `StudioPostCounts`, `PostSummary`, `PostPage`, `PublicPost`, `Tag`, `TagList`, `NewPost`, `PostChanges`, `TagsUpdate`, `ContactMessage`, `Health`, `Problem` and `FieldError`. Path and query parameters SHALL stay expanded as parameters.

#### Scenario: The post
- **WHEN** a client reads `GET /studio/posts/{id}` and `PATCH /studio/posts/{id}` in the document
- **THEN** both 200 responses reference the same `Post` component

#### Scenario: Nested reuse
- **WHEN** a client reads the components
- **THEN** `StudioPostPage` items reference `StudioPostSummary`, `PostPage` items reference `PostSummary`, the tags of `Post`, `StudioPostSummary`, `PostSummary` and `PublicPost` reference `Tag`, and `Problem.errors` items reference `FieldError`

#### Scenario: Post counts
- **WHEN** a client reads `GET /studio/posts/counts` in the document
- **THEN** its 200 response references `StudioPostCounts`, which has exactly the integer properties `draft` and `published`, both required

#### Scenario: Problem
- **WHEN** a client reads any error response in the document
- **THEN** it references the `Problem` component instead of repeating its fields

#### Scenario: Stable names only
- **WHEN** a client lists the keys of `components.schemas`
- **THEN** they are exactly the 16 names in this requirement, and none is a generated name such as `def-0`

#### Scenario: Parameters stay expanded
- **WHEN** a client reads `GET /posts`, `GET /studio/posts`, `GET /studio/posts/counts` and `GET /studio/posts/{id}`
- **THEN** these are query parameters, not references to a component: `limit` and `cursor` on `GET /posts`; `limit`, `cursor`, `status`, `tag`, `q`, `sort` and `order` on `GET /studio/posts`; exactly `tag` and `q` on `GET /studio/posts/counts`
- **AND** `id` is a path parameter, not a reference to a component

### Requirement: Timestamps are documented as date-time
Every timestamp field (`publishedAt`, `createdAt`, `updatedAt`, `expiresAt`) SHALL be documented as a string with `format: date-time`; `publishedAt` on the owner's post also allows null. The values the API sends SHALL not change.

#### Scenario: Documented format
- **WHEN** a client reads the `Post` component
- **THEN** `createdAt` is a `date-time` string and `publishedAt` is a `date-time` string or null

#### Scenario: Unchanged values
- **WHEN** a client reads a post after the contract is added
- **THEN** its timestamps keep the form `2026-12-27T08:09:00.000Z`

#### Scenario: Session expiry
- **WHEN** a client reads the 201 response of `POST /auth/sessions`
- **THEN** its `expiresAt` is a `date-time` string

### Requirement: The contract is not served over HTTP
The API SHALL NOT serve the document or a documentation page. Clients read the file from the repository.

#### Scenario: No document route
- **WHEN** a client sends `GET /openapi.json`, `GET /openapi.yaml` or `GET /documentation`
- **THEN** the API responds 404 with a problem+json body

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
