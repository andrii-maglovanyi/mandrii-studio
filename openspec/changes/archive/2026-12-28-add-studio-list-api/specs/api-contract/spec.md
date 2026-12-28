## MODIFIED Requirements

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
- **THEN** each documents 400 for bad paging input, and `GET /studio/posts` also for bad filter and sort values

#### Scenario: Contact form
- **WHEN** a client reads `POST /contact` in the document
- **THEN** it documents 429 with a `Retry-After` header and 503

#### Scenario: Operation without a default response
- **WHEN** a route declares no `default` error response
- **THEN** `npm test` fails and names the route

### Requirement: Shared bodies are named components
These schemas SHALL each appear once under `components.schemas`, under these names, and be referenced with `$ref` everywhere they are used, including inside other components: `Post`, `StudioPostSummary`, `StudioPostPage`, `PostSummary`, `PostPage`, `PublicPost`, `Tag`, `TagList`, `NewPost`, `PostChanges`, `TagsUpdate`, `ContactMessage`, `Health`, `Problem` and `FieldError`. Path and query parameters SHALL stay expanded as parameters.

#### Scenario: The post
- **WHEN** a client reads `GET /studio/posts/{id}` and `PATCH /studio/posts/{id}` in the document
- **THEN** both 200 responses reference the same `Post` component

#### Scenario: Nested reuse
- **WHEN** a client reads the components
- **THEN** `StudioPostPage` items reference `StudioPostSummary`, `PostPage` items reference `PostSummary`, the tags of `Post`, `StudioPostSummary`, `PostSummary` and `PublicPost` reference `Tag`, and `Problem.errors` items reference `FieldError`

#### Scenario: Problem
- **WHEN** a client reads any error response in the document
- **THEN** it references the `Problem` component instead of repeating its fields

#### Scenario: Stable names only
- **WHEN** a client lists the keys of `components.schemas`
- **THEN** they are exactly the 15 names in this requirement, and none is a generated name such as `def-0`

#### Scenario: Parameters stay expanded
- **WHEN** a client reads `GET /posts`, `GET /studio/posts` and `GET /studio/posts/{id}`
- **THEN** `limit` and `cursor` (and on `GET /studio/posts` also `status`, `tag`, `sort` and `order`) are query parameters and `id` is a path parameter, not references to a component
