# Tasks

## 1. Local database and dependencies

- [ ] 1.1 Add `compose.yaml`, `db/init/01-test-db.sql` and `.env.example` (design §11). This is configuration with no unit test; verify each scenario of the `database` spec's "Local database runs from Compose" by command, and paste the output into the commit message:
  - With a fresh volume, `docker compose up -d --wait` returns once the database is healthy.
  - `docker compose exec postgres psql -U mandrii -c '\l'` lists `mandrii` and `mandrii_test`, both owned by `mandrii`.
  - `lsof -nP -iTCP:5432 -sTCP:LISTEN` shows `127.0.0.1` only.
  - A row written to a scratch table survives `docker compose down` followed by `docker compose up -d --wait`.
  - `POSTGRES_PASSWORD= docker compose config` fails naming `POSTGRES_PASSWORD`.

  Add the root README's Docker requirement and the `api/README.md` sections on starting, connecting (`psql` and GUI settings) and resetting the database, with a warning about `down -v`. Update the database line in `openspec/config.yaml`. Add the backlog entries for production roles, a readiness endpoint and retry columns.
- [ ] 1.2 Install `kysely`, `pg` and `@types/pg` (dev) in `api/` (approved). Verify `npm ls kysely pg @types/pg -w api` shows them, the lockfile changes only for them and their dependencies, `npm audit` reports 0 vulnerabilities, and `npm test`, `npm run lint` and `npm run typecheck` still exit 0.

## 2. Test database and connection

- [ ] 2.1 Start with failing tests in `api/src/testing/test-database-url.test.ts` for a pure `checkTestDatabaseUrl(value)` (design §8):
  - "unset is rejected naming TEST_DATABASE_URL";
  - "a URL naming mandrii is rejected, saying the name must end in _test";
  - "mandrii_test is accepted";
  - "the name is read correctly from a URL with ?sslmode=disable";
  - "a value that isn't a URL is rejected and the message doesn't contain it".

  Begin with a stub that accepts everything, so the failures are assertion failures. Verify the tests pass.
- [ ] 2.2 Add `api/vitest.config.ts` (`fileParallelism: false`, `globalSetup`). Add `global-setup.ts`, which loads `../.env`, runs the check from 2.1 and provides the URL. Add `api/src/testing/database.ts` (`testDatabase`, `resetDatabase`). Start with failing tests in `api/src/db/database.test.ts` for `createDatabase` (design §5):
  - "SELECT 1 works on the test database";
  - "a query longer than statementTimeout is cancelled with code 57014", using a 200 ms timeout and `pg_sleep(1)`;
  - "connecting to a TCP server that never answers fails within connectionTimeout", using a local `net` server that accepts and stays silent;
  - "sessions show application_name mandrii-api in pg_stat_activity";
  - "an idle connection ended with pg_terminate_backend calls onPoolError, and the next query succeeds".

  Begin with a `createDatabase` that passes only the URL to the pool, so the timeout, name and error-handler tests fail by assertion. Verify the tests pass, and that `npm test` with `TEST_DATABASE_URL` naming `mandrii` stops before any test with the `_test` message.

## 3. Migrations and schema

- [ ] 3.1 Start with failing tests in `api/src/db/migrate.test.ts` for `migrateToLatest(db, folder)`, using fixture migrations in a throwaway `migrator_test` schema (design §4):
  - "applies pending migrations in name order and returns their names";
  - "a second run applies none";
  - "when the second of two fails, neither is applied and the error names it";
  - "an applied migration missing from the folder makes it fail and apply nothing";
  - "a new migration sorting before an applied one makes it fail and apply nothing".

  Begin with a stub that returns an empty list. Verify the tests pass. Then break the code to check the tests can fail: set `allowUnorderedMigrations: true` and watch the out-of-order test fail, then revert.
- [ ] 3.2 Start with failing tests in `api/src/db/migrate-cli.test.ts` that spawn the CLI against a fixture folder:
  - "prints each applied name and exits 0";
  - "prints No pending migrations on a second run";
  - "an unreachable DATABASE_URL exits 1 and the output doesn't contain the password".

  Add `migrate-cli.ts`, `npm run migrate -w api` and the root `migrate` script (design §4). Make `global-setup.ts` migrate the test database to latest. Verify the tests pass, and that `npm run migrate` against `mandrii` prints "No pending migrations" (no migrations exist yet). Document adding a migration, and the never-edit rule, in `api/README.md`.
- [ ] 3.3 Start with failing tests in `api/src/db/schema.test.ts` for the posts table. First add `0001-create-posts.ts` with the columns only, no constraints and no index, so the tests fail by assertion rather than with "relation does not exist".
  - Each scenario of the posts spec's "Stored post rules": a published post without a date is rejected with `posts_published_has_date`; a published post with a date is stored; a draft keeps its old date; status `archived` is rejected; a bad slug, a blank title or a 100 001-character body is rejected, each with its constraint name.
  - A duplicate slug fails with `23505` and `posts_slug_key`.
  - The `database` spec's "Ids are assigned by the database": a version 7 UUID, later rows sort later, a duplicate id is rejected.
  - `posts_public_list_idx` exists in `pg_indexes` with `WHERE (status = 'published'::text)`.

  Add the constraints and the index (design §3). Verify the tests pass.
- [ ] 3.4 Start with failing tests in `schema.test.ts` for each scenario of the `tags` spec. First add `0002-create-tags.ts` and `0003-create-post-tags.ts` without constraints, the case-insensitive name index, foreign keys or `post_tags_tag_id_idx`. Add those (design §3). Verify the tests pass, including that `post_tags_tag_id_idx` exists.
- [ ] 3.5 Start with failing tests in `schema.test.ts` for each scenario of the `contact-messages` spec, plus the existence and definition of the three contact indexes. Make "one notification sent" a query using the unsent index's condition, and make "found regardless of case" a query on `lower(email) = lower($1)`. First add `0004-create-contact-messages.ts` without constraints, the `delete_after` default or indexes. Add them (design §3). Verify the tests pass and `npm run migrate` against `mandrii` applies all four migrations.

## 4. Posts in Postgres

- [ ] 4.1 Add `createPostgresPostStore(db)` (design §6) with methods that return empty or wrong results. Switch `posts.test.ts` from the in-memory store to the test store with `resetDatabase()` in `beforeEach`. The existing create, read and list tests now fail by assertion. Add failing tests:
  - "GET with ids abc, an uppercase UUID and a 37-character string gives 404 and writes no error-level log";
  - "a post created through one app is returned by a second app on the same database" (restart);
  - "list orders by creation even for posts created in one transaction".

  Implement `create`, `get` and `list`. Verify the tests pass. If the existing tests that pass before implementing were not red, check they can fail by breaking `get`, then revert.
- [ ] 4.2 With the PATCH and DELETE tests from `posts.test.ts` now on the test store (failing by assertion), add failing tests:
  - "two creates with the same slug at once: one 201, one 409, one post stored";
  - "two PATCHes giving two posts the same slug at once: one 409";
  - "PATCH keeps the post's own slug: 200".

  Implement `update` and `remove` with `23505` mapping. Verify the tests pass. Then replace the mapping with a slug lookup before the insert and watch the concurrent test fail, then revert.
- [ ] 4.3 Refactor, keeping assertions: delete the in-memory store, and make `store` required in `buildApp`. Switch `problem`, `request-id`, `logging` and `health` tests to the test store, keeping the stubs (`leakyStore`, throwing store) where a test needs a misbehaving store. Widen `Post.status` (design §6). Verify:
  - typecheck, lint and all tests pass;
  - `grep -rniE "in-?memory|createInMemoryPostStore|InMemoryPostStoreOptions"` over `api/`, `README.md`, `docs/` and `openspec/specs/` finds nothing stale;
  - the first line of `api/README.md` no longer says posts live in memory.
- [ ] 4.4 Start with failing tests in `posts.test.ts` and `health.test.ts`:
  - "GET /posts with a database that never answers gives 500 problem+json within 10 s";
  - "GET /posts while another connection holds an ACCESS EXCLUSIVE lock on posts gives 500 once statementTimeout passes", using a short timeout;
  - "GET /health with a database that never answers responds 200 within 1 s".

  The first two should fail on the defaults from 2.2's stub. If they pass at once, prove they can fail by removing the timeouts from `createDatabase`, then revert. Verify the tests pass.

## 5. Logs

- [ ] 5.1 Start with failing tests in `logging.test.ts`:
  - "a 500 caused by a rejected contact_messages row holding ann@example.com logs code 23514 and the constraint name, and no line contains ann@example.com", using a stub store whose method runs that insert;
  - "a 409 slug clash writes no line containing Key (slug)=".

  Add the `err.detail`, `err.where` and `err.internalQuery` redact paths (design §10). Verify the tests pass and the README's Logs section mentions it.

## 6. Startup and shutdown

- [ ] 6.1 Start with failing tests in `config.test.ts`:
  - "DATABASE_URL is required in development, test and production";
  - "mysql://mandrii:s3cret@… is rejected naming DATABASE_URL, without s3cret in the message";
  - "a value that isn't a URL is rejected without being quoted";
  - "postgres:// and postgresql:// are accepted".

  Update the tests whose valid-config assertions change, because the spec now requires `DATABASE_URL`. Add `databaseUrl` to `readConfig` (design §9). Verify the tests pass and the README's configuration table lists `DATABASE_URL`.
- [ ] 6.2 Start with failing tests in `server.test.ts`:
  - "DATABASE_URL naming a closed port exits 1 within 10 s, logs database unreachable, and nothing listens";
  - "a wrong password wrong-s3cret exits 1 and neither stdout nor stderr contains wrong-s3cret";
  - "no DATABASE_URL exits 1 naming it".

  Pass the test database URL to the existing server tests, as the spec now requires. Wire `createDatabase`, `SELECT 1`, the pool-error log and the store into `server.ts`, and add `--env-file-if-exists=../.env` to the `dev` script (design §9). Verify the tests pass, and that `npm run dev` with `.env` serves `GET /posts`.
- [ ] 6.3 Start with a failing test in `shutdown.test.ts`: "during close a slow request still queries the database, and after close the pool is ended". Use a test app with a slow route that queries after a delay, the hook from `server.ts` extracted as `closeDatabaseOnClose(app, db)`, and a check that a query after close rejects. Begin with the hook doing nothing. Verify the test passes and the README's Stopping section mentions closing database connections.

## 7. CI and dependency updates

- [ ] 7.1 Add the `docker compose up -d --wait --wait-timeout 120 postgres` step and the `POSTGRES_PASSWORD` and `TEST_DATABASE_URL` variables to the `checks` job. Add the `docker-compose` Dependabot entry that ignores `postgres` majors (design §12). Verify:
  - locally, `POSTGRES_PASSWORD=ci docker compose up -d --wait --wait-timeout 120 postgres` on a fresh volume, followed by `npm test`, passes;
  - after pushing the branch, the CI log shows the database healthy, the migrations applied and the tests passing;
  - GitHub's Dependabot page lists the `docker-compose` ecosystem without errors.

## 8. Integration check

- [ ] 8.1 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate add-database --strict`. Then do a live run on a fresh volume:
  1. `docker compose down -v`, then `docker compose up -d --wait`.
  2. `npm run migrate` prints the four migrations.
  3. Start `npm run dev`, create a post with `curl`, stop the server with Ctrl+C and check it exits 0, then start it again. `GET /posts/{id}` still returns the post.
  4. `psql` shows the row, and `\d posts` matches design §3.

  Paste the output into the task notes.

## Workflow follow-up

- Request code review (`requesting-code-review`) on the branch's commits and fix findings test-first.
- Archive the change (`openspec-archive-change`), so the spec updates merge with the code.
- Finish the branch (`finishing-a-development-branch`): push `change/add-database` and open a pull request.
