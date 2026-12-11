# Proposal

## Why

The blog needs posts, and posts need an API before the studio or the site can create or show them. The repo has no code yet, so this change also sets up the first TypeScript service (`api/`) with the checks AGENTS.md expects (`npm test`, `npm run lint`, `npm run typecheck`). Keeping storage in memory lets the HTTP contract settle before a database is chosen.

## What Changes

- New npm workspaces monorepo root with one workspace, `api/` (Fastify, TypeScript strict, Vitest, ESLint).
- `GET /health`: reports that the API is up.
- Posts API, stored in memory (data is lost on restart):
  - `POST /posts`: creates a draft post from `title`, `slug` and `body`. Returns 201, the post with `status: "draft"`, and a `Location: /posts/{id}` header. A slug already used by another post is rejected with 409.
  - `GET /posts`: lists all posts.
  - `GET /posts/{id}`: returns one post, or 404.
  - `PATCH /posts/{id}`: changes only the fields sent (`title`, `slug`, `body`); 404 if the post doesn't exist.
  - `DELETE /posts/{id}`: returns 204; deleting the same post again returns 404.
- All errors are RFC 9457 `application/problem+json`.

## Capabilities

### New Capabilities
- `posts`: creating, listing, reading, changing and deleting blog posts through the API, including slug uniqueness and draft status.
- `api-health`: a health endpoint that tells a caller or the host whether the API is running.
- `api-errors`: the RFC 9457 problem+json shape every API error uses, including per-field validation errors.

### Modified Capabilities
None.

## Out of scope

- A database or any persistence across restarts (the context says to decide storage only when a change needs it; this one doesn't).
- Authentication. Writes are meant to be owner-only, but sign-in is a separate change. The API must not be deployed publicly until that lands.
- Publishing, scheduling or any status other than `draft`; the client cannot set `status`.
- Pagination, filtering, sorting options and lookup by slug.
- The web site, the studio UI, an OpenAPI document, CI, Playwright and pre-commit hooks (all in `docs/backlog.md` or later changes).
- Deployment.

## Impact

- New files: root `package.json` (workspaces) and lockfile, shared TypeScript and ESLint config, `api/` package.
- New dev and runtime dependencies (listed with reasons in `design.md`); they need the user's approval before install, per AGENTS.md.
- No existing code, specs or services are affected.
