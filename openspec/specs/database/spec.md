# database Specification

## Purpose

Runs the PostgreSQL database the API stores its data in, changes its schema only through ordered migrations, and keeps tests away from any database that isn't a test database.

## Requirements

### Requirement: Local database runs from Compose
`docker compose up` SHALL start PostgreSQL 18 with a `mandrii` database for development and a `mandrii_test` database for tests, both owned by the `mandrii` role. Its port SHALL be published on the loopback address only. Its data SHALL survive the container being removed and created again. A health check SHALL report it healthy only once a password login to `mandrii_test` succeeds.

#### Scenario: First start
- **WHEN** a developer runs `docker compose up -d --wait` with no database volume yet
- **THEN** the command returns once the database is healthy
- **AND** the databases `mandrii` and `mandrii_test` exist, both owned by `mandrii`

#### Scenario: Data survives a new container
- **WHEN** a row is written, then `docker compose down` and `docker compose up -d --wait` are run
- **THEN** the row is still there

#### Scenario: Not reachable from the network
- **WHEN** the database is running
- **THEN** its port accepts connections on `127.0.0.1` and on no other address of the machine

#### Scenario: Password missing
- **WHEN** `docker compose up` runs without `POSTGRES_PASSWORD` set in the environment or in `.env`
- **THEN** Compose refuses to start and names `POSTGRES_PASSWORD`

#### Scenario: Test database missing
- **WHEN** the volume was created without `mandrii_test`, for example before the init script existed
- **THEN** the health check never reports healthy, and `docker compose up -d --wait` fails

### Requirement: Migrations are applied by one command
`npm run migrate` SHALL apply every migration not yet applied to the database named by `DATABASE_URL`, in the order of their names. It SHALL print the name of each applied migration and exit 0. If any migration in the run fails, it SHALL apply none of that run's migrations, name the failed one, and exit 1.

#### Scenario: Empty database
- **WHEN** `npm run migrate` runs against an empty database
- **THEN** every migration is applied in name order, each name is printed, and the command exits 0

#### Scenario: Nothing pending
- **WHEN** `npm run migrate` runs a second time with no new migrations
- **THEN** no migration is applied, the output says so, and the command exits 0

#### Scenario: A migration fails
- **WHEN** two migrations are pending and the second one fails
- **THEN** the command exits 1 and names the second migration
- **AND** the database has no change from either migration

#### Scenario: Database unreachable
- **WHEN** `npm run migrate` runs while no database answers at `DATABASE_URL`
- **THEN** the command exits 1 with a message that doesn't contain the password

#### Scenario: Long migration
- **WHEN** a migration runs for longer than the API's 5-second query limit
- **THEN** it is not cancelled for that reason

### Requirement: Migrations run in a fixed order
`npm run migrate` SHALL refuse to run, applying nothing and exiting 1, when a migration recorded as applied is missing from the migrations folder, or when a pending migration sorts before one already applied. Editing an applied migration isn't detected; the rule against it is documented for developers.

#### Scenario: Applied migration removed
- **WHEN** a migration that was applied has been deleted or renamed
- **THEN** `npm run migrate` exits 1, names it, and applies nothing

#### Scenario: New migration out of order
- **WHEN** a new migration's name sorts before the last applied migration
- **THEN** `npm run migrate` exits 1 and applies nothing

### Requirement: Tests use only a test database
The test run SHALL connect only to the database named by `TEST_DATABASE_URL`. It SHALL refuse to start, changing nothing, unless that URL names a database ending in `_test` on a loopback host, and differs from `DATABASE_URL` when that is set. Each test run SHALL rebuild the test database's schema from empty by applying every migration.

#### Scenario: Test database
- **WHEN** `TEST_DATABASE_URL` names `mandrii_test` on `127.0.0.1`
- **THEN** the test run rebuilds its schema with every migration and the tests run against it

#### Scenario: Development database named
- **WHEN** `TEST_DATABASE_URL` names `mandrii`
- **THEN** the test run stops before any test, says the database name must end in `_test`, and no table in `mandrii` changes

#### Scenario: Same URL as the app
- **WHEN** `TEST_DATABASE_URL` and `DATABASE_URL` name the same database
- **THEN** the test run stops before any test and names both variables

#### Scenario: Remote host
- **WHEN** `TEST_DATABASE_URL` names a host other than `127.0.0.1`, `::1` or `localhost`
- **THEN** the test run stops before any test

#### Scenario: Variable missing
- **WHEN** `TEST_DATABASE_URL` is unset
- **THEN** the test run stops before any test and names `TEST_DATABASE_URL`

### Requirement: Ids are assigned by the database
Every table with an `id` column SHALL have the database assign it as a version 7 UUID when a row is inserted without one. Such ids are unique, can't be guessed from other ids, and are roughly in creation order. Ordering of rows SHALL NOT rely on ids alone.

#### Scenario: Row inserted without an id
- **WHEN** a row is inserted into `posts`, `tags` or `contact_messages` without an `id`
- **THEN** its `id` is a version 7 UUID

#### Scenario: Rows from one connection
- **WHEN** two rows are inserted into the same table one after the other on the same connection
- **THEN** the second row's `id` sorts after the first row's

#### Scenario: Duplicate id
- **WHEN** a row is inserted with the `id` of an existing row in the same table
- **THEN** the database rejects the insert
