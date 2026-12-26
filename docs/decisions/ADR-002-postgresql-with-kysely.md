# ADR-002: Use PostgreSQL with Kysely for the API's data

- Status: Accepted
- Date: 2026-12-26, in the add-database change. Its `design.md` (archived under `openspec/changes/archive/`) has the full reasoning and the schema.

## Context

The API kept posts in memory, so every restart lost them. It needs durable storage before it can go on the production host. Tags and contact form messages come soon after. The constraints that shape the choice:

- Solo developer, one cheap production host. The database must be easy to run, back up and move between hosts.
- Learning project. The SQL should stay visible: tables, constraints and indexes are part of what the project teaches.
- The API validates input, but the stored data must stay correct even if a later endpoint, a script or a manual edit gets it wrong.
- TypeScript strict. Queries should be type-checked against the tables.
- Few dependencies. Every package is reviewed for supply-chain risk.
- Development, CI and production must run the same database.

## Options considered

Database:

- **PostgreSQL**: open source, offered by almost every host (managed or on a VPS), with partial and expression indexes, check constraints, real concurrency and built-in UUIDv7 ids since version 18.
- **SQLite**: no server, one file. Simple, but production would differ from what managed hosts offer, and concurrent writes are limited.

Data access:

- **Kysely + `pg`**: a typed SQL query builder with no dependencies of its own and a built-in migrator. You write the SQL and the table types.
- **Drizzle**: tables defined in TypeScript, which generates both the types and the migrations. One source of truth, but the SQL is generated rather than designed, and 1.0 is still in beta with breaking changes.
- **Prisma**: its own schema language and a generated client. It hides the most SQL of the three and brings the most tooling.
- **Plain `pg`**: no extra package, but no type checking of queries.

## Decision

We use PostgreSQL, through Kysely and the `pg` driver. We chose Postgres over SQLite so production runs what development runs, on any host. We chose Kysely over Drizzle and Prisma because it keeps the SQL visible, has a settled API (0.29, while Drizzle is mid-way to 1.0) and adds one dependency-free package. We accept that table types are written by hand and could drift from the schema.

What this includes:

1. **The database enforces the rules too.** Every field rule the API checks is repeated as a named `CHECK`, `UNIQUE` or foreign key constraint, so bad data can't be stored by any path. The API's messages are for people; the constraints are the guarantee. Lengths and patterns use `text` with `CHECK`, not `varchar(n)` or Postgres enums, because a constraint is a one-line change. Times are `timestamptz`.
2. **Ids are UUIDv7, assigned by Postgres** (`DEFAULT uuidv7()`). Unlike a counting `bigint`, they don't reveal how many rows exist or let anyone guess a neighbour's URL. Unlike random UUIDv4, they are time-ordered, so inserts stay cheap. The timestamp inside is readable, which is fine: `createdAt` is public anyway. An unguessable id is not access control.
3. **Migrations are forward-only and run as their own step.** `npm run migrate` applies pending migrations in name order, in one transaction, behind Kysely's lock. It never runs at API startup (Twelve-Factor's "admin process"; Heroku's release phase works the same way). There are no down migrations: a fix is a new migration. Once a migration is merged or applied outside the test database, it is never edited, because databases that already ran it won't run it again. Kysely doesn't detect edits, so this is a documented rule.
4. **Migrations get different limits from the API.** API queries are cancelled after 5 s; migrations have no time limit but give up after waiting 5 s for a lock, so they can't stall the API.
5. **One implementation of storage.** The in-memory store was removed. Tests run against a real `mandrii_test` database, rebuilt from empty with every migration on each run, so the tests also prove the migrations work.
6. **The same Postgres everywhere.** `compose.yaml` runs PostgreSQL 18 for development and CI. Production will use the newest major version its host supports.

## Consequences

Easier:

- Posts survive restarts and deploys.
- Constraint names in errors say exactly which rule failed, and the API maps a duplicate slug (`23505` on `posts_slug_key`) to 409 without a racy lookup first.
- Schema changes are reviewed as plain SQL in a pull request, and CI proves each one applies from empty.
- Adding tags and contact messages later needs endpoints, not a storage design: their tables already exist.

Harder:

- Development and tests need Docker running, and test files run one at a time because they share one database.
- Table types in `api/src/db/types.ts` are written by hand. A mismatch with the schema is caught by tests or the typecheck, not prevented.
- Rules live in two places, the API's schemas and the migrations, and must be changed together.
- Postgres major upgrades are manual: a dump and restore, or `pg_upgrade`. Dependabot proposes minor and patch updates only.
- We are tied to Postgres features (`uuidv7()`, partial indexes, `timestamptz`). Moving to another database would mean rewriting the migrations, but the store interface keeps the routes untouched.

## Revisit when

- Drizzle 1.0 is stable and hand-written table types have caused real drift: consider Drizzle, or `kysely-codegen` to generate the types.
- A table grows large enough that migrations need `CREATE INDEX CONCURRENTLY` or expand-and-contract steps: run those outside Kysely's transaction.
- The production host is chosen: set the Postgres major version, add an owner role for migrations and a limited app role, and add backups.
- Another service needs this data: it goes through the API's OpenAPI contract or a queue, never this database.
