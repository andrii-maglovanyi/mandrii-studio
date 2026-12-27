# ADR-002: Use PostgreSQL with Kysely for the API's data

- Status: Accepted
- Date: 2026-12-26, in the add-database change. That change's `design.md`, at `openspec/changes/archive/2026-12-26-add-database/design.md`, has the full reasoning and the schema.
- Updated 2026-12-27: wording on which rules the database enforces, how table-type drift is caught, and Kysely's maturity corrected to match the code. The decision is unchanged.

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
- **Drizzle**: tables defined in TypeScript, which generates both the types and the migrations. One source of truth, but the SQL is generated rather than designed. At the time of this decision its stable release was 0.45.4 and 1.0, with breaking changes, was at release candidate (1.0.0-rc.6).
- **Prisma**: its own schema language and a generated client. It hides the most SQL of the three and brings the most tooling.
- **Plain `pg`**: no extra package, but no type checking of queries.

## Decision

We use PostgreSQL, through Kysely and the `pg` driver. We chose Postgres over SQLite so production runs what development runs, on any host. We chose Kysely over Drizzle and Prisma because it keeps the SQL visible, is mature and stable in practice even before 1.0 (0.29 at the time, while Drizzle's 1.0 isn't released yet) and adds one dependency-free package. We accept that table types are written by hand and could drift from the schema.

What this includes:

1. **The database enforces the stored invariants too.** The rules that define a valid row are repeated as named `CHECK`, `UNIQUE` or foreign key constraints: field lengths, the slug format, a visible character in titles, names and messages, a published post having a date, unique slugs and tag names, and the links between posts and tags. So no path can store a row that breaks them. Some API rules stay in the application on purpose, because they are about the input or a constraint can't express them simply: the email format (the database checks only its length), the limit of 5 tags per post, and how a tag name is normalised and turned into its slug (the database checks the slug's format, not that it matches the name). The API's messages are for people; the constraints are the guarantee for the rules they cover. Lengths and patterns use `text` with `CHECK`, not `varchar(n)` or Postgres enums, because a constraint is a one-line change. Times are `timestamptz`.
2. **Ids are UUIDv7, assigned by Postgres** (`DEFAULT uuidv7()`). Unlike a counting `bigint`, they don't reveal how many rows exist or let anyone guess a neighbour's URL. Unlike random UUIDv4, they are time-ordered, so inserts stay cheap. The timestamp inside is readable, which is fine: `createdAt` is public anyway. An unguessable id is not access control.
3. **Migrations are forward-only and run as their own step.** `npm run migrate` applies pending migrations in name order, in one transaction, behind Kysely's lock. It never runs at API startup (Twelve-Factor's "admin process"; Heroku's release phase works the same way). There are no down migrations: a fix is a new migration. Once a migration is merged or applied outside the test database, it is never edited, because databases that already ran it won't run it again. Kysely doesn't detect edits, so this is a documented rule.
4. **Migrations get different limits from the API.**
   - API connections give up after 3 s trying to connect. The server cancels any API query after 5 s (`statement_timeout`). A client-side 6 s limit covers a connection that stops answering, which the server can't cancel, and that connection is then discarded.
   - Migrations have no query time limit, because an index build or table rewrite can take minutes. They give up after waiting 5 s to acquire each lock (`lock_timeout`), so they don't queue indefinitely behind live traffic.
   - That doesn't stop a migration from blocking the API: once it holds a strong lock (such as `ACCESS EXCLUSIVE` for many `ALTER TABLE`s), API queries wait for it and fail after their own 5 s. For now, a migration that takes a strong lock runs in a short maintenance window: stop the API, migrate, start the new version. That's acceptable for a solo blog. When uptime matters, lock-heavy changes use expand-and-contract steps and operations such as `CREATE INDEX CONCURRENTLY`.
5. **One implementation of storage.** The in-memory store was removed. Tests run against a real `mandrii_test` database, rebuilt from empty with every migration on each run, so the tests also prove the migrations work.
6. **The same Postgres everywhere.** `compose.yaml` runs PostgreSQL 18 for development and CI, and production runs 18 too. 17 and older can't run the migrations, because they lack the built-in `uuidv7()`. A major upgrade is its own change, applied to every environment together.

## Consequences

Easier:

- Posts survive restarts and deploys.
- Constraint names in errors say exactly which rule failed, and the API maps a duplicate slug (`23505` on `posts_slug_key`) to 409 without a racy lookup first.
- Schema changes are reviewed as plain SQL in a pull request, and CI proves each one applies from empty.
- Tags and contact messages start from tables and constraints that already exist. Those schemas are initial, not final: their endpoints and jobs may need more, such as retry state for notifications, tag limits and ordering, or retention changes, which come as new migrations.

Harder:

- Development and tests need Docker running, and test files run one at a time because they share one database.
- Table types in `api/src/db/types.ts` are written by hand. The typecheck compares the code with those types, not with the real schema, so a mismatch is caught only if an integration test reads or writes the affected column. Nothing prevents it.
- Rules live in two places, the API's schemas and the migrations, and must be changed together.
- Postgres major upgrades are manual: a dump and restore, or `pg_upgrade`. Dependabot proposes minor and patch updates only.
- We are tied to Postgres features (`uuidv7()`, partial indexes, `timestamptz`). Moving to another database would mean rewriting the migrations, but the store interface keeps the routes untouched.

## Revisit when

- Drizzle 1.0 is stable and hand-written table types have caused real drift: consider Drizzle, or `kysely-codegen` to generate the types.
- A table grows large enough that migrations need `CREATE INDEX CONCURRENTLY` or expand-and-contract steps: run those outside Kysely's transaction.
- The production host is chosen: confirm it offers PostgreSQL 18, add an owner role for migrations and a limited app role, add backups, and decide how a deploy runs migrations (the maintenance window above, or a release step before the new version starts).
- The site needs to stay up during deploys: switch lock-heavy migrations to expand-and-contract.
- Another service needs this data: it goes through the API's contract (OpenAPI over HTTP) or a documented queue message, never this database.
