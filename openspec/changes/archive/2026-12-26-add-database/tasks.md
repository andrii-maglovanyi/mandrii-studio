# Tasks

Every task ends with `npm test`, `npm run lint` and `npm run typecheck` passing, and is committed on its own.

## 1. Local database and dependencies

- [x] 1.1 Add `compose.yaml`, `db/init/01-test-db.sql` and `.env.example` (design §11). This is configuration with no unit test. Verify each scenario of the `database` spec's "Local database runs from Compose" by command, and paste the output into the commit message:
  - With a fresh volume, `docker compose up -d --wait` returns once the database is healthy.
  - `docker compose exec postgres psql -U mandrii -c '\l'` lists `mandrii` and `mandrii_test`, both owned by `mandrii`.
  - `lsof -nP -iTCP:5432 -sTCP:LISTEN` shows `127.0.0.1` only.
  - A row written to a scratch table survives `docker compose down` followed by `docker compose up -d --wait`.
  - `POSTGRES_PASSWORD= docker compose config` fails naming `POSTGRES_PASSWORD`.
  - After `docker compose exec postgres dropdb -U mandrii mandrii_test` and a container restart, the health check reports unhealthy. Then reset with `down -v`.

  Add the root README's Docker requirement and the `api/README.md` sections on:
  - starting the database;
  - connecting with `psql` and a GUI;
  - the `.env` passwords, including percent-encoding;
  - resetting, with a warning about `down -v`.

  Update the database line in `openspec/config.yaml`. Add the backlog entries for production roles, a readiness endpoint, and retry columns.
- [x] 1.2 Install `kysely`, `pg` and `@types/pg` (dev) in `api/` (approved). Verify:
  - `npm ls kysely pg @types/pg -w api` shows them;
  - the lockfile changes only for them and their dependencies;
  - `npm audit` reports 0 vulnerabilities;
  - the checks pass.

## 2. Test database and connections

- [x] 2.1 Start with failing tests in `api/src/testing/test-database-url.test.ts` for the pure `checkTestDatabaseUrl(testUrl, appUrl)` (design §8). Begin with a stub that accepts everything, so the failures are assertion failures:
  - "unset is rejected naming TEST_DATABASE_URL";
  - "a URL naming mandrii is rejected, saying the name must end in _test";
  - "mandrii_test on 127.0.0.1, ::1 or localhost is accepted";
  - "a host of db.example.com is rejected";
  - "the same host, port and database as DATABASE_URL is rejected naming both variables";
  - "the name is read correctly from a URL with ?sslmode=disable";
  - "a value that isn't a URL is rejected, and no message contains either value".

  Verify the tests pass.
- [x] 2.2 Start with failing tests in `api/src/db/database.test.ts` (design §5). Begin with constructors that pass only the URL to the pool, so the settings tests fail by assertion.

  For `createDatabase`:
  - "SELECT 1 works on the test database";
  - "a query longer than statementTimeout is cancelled with code 57014", using 200 ms and `pg_sleep(1)`;
  - "connecting to a TCP server that never answers fails within connectionTimeout", using a local `net` server that accepts and stays silent;
  - "sessions show application_name mandrii-api";
  - "an idle connection ended with pg_terminate_backend calls onPoolError, and the next query succeeds".

  For `createMigrationDatabase`:
  - "statement_timeout is 0, lock_timeout is 5s and application_name is mandrii-migrate".

  Also add `api/vitest.config.ts` (`fileParallelism: false`, `globalSetup`), `global-setup.ts` (steps 1 to 3 and 5 of design §8, schema rebuild without migrations yet), and `api/src/testing/database.ts` (`testDatabase`, `resetDatabase`).

  Verify the tests pass, and that `npm test`:
  - with `TEST_DATABASE_URL` naming `mandrii` stops before any test with the `_test` message;
  - with `DATABASE_URL` equal to `TEST_DATABASE_URL` stops naming both;
  - shows no `DATABASE_URL` in a worker's `process.env`, proven by one assertion in `database.test.ts`.

## 3. Migrations and schema

- [x] 3.1 Start with failing tests in `api/src/db/migrate.test.ts` for `migrateToLatest(db, { folder, migrationTableSchema })`, using fixture folders and the throwaway `migrator_test` schema (design §4). Begin with a stub that returns an empty list.
  - "applies pending migrations in name order and returns their names";
  - "a second run applies none";
  - "when the second of two fails, neither is applied and the error names it";
  - "an applied migration missing from the folder makes it fail and apply nothing";
  - "a new migration sorting before an applied one makes it fail and apply nothing".

  Verify the tests pass. Then set `allowUnorderedMigrations: true`, watch the out-of-order test fail, and revert.
- [x] 3.2 Start with failing tests in `api/src/db/migrate-command.test.ts`. They call `runMigrateCommand` in-process with a fixture folder and `migrator_test`:
  - "writes each applied name and resolves 0";
  - "writes No pending migrations on a second run";
  - "a failing migration resolves 1 and writes its name";
  - "a fixture migration records statement_timeout 0 and lock_timeout 5s";
  - "a closed port resolves 1 and nothing written contains the password".

  Add `migrate-command.ts`, `migrate-main.ts`, `npm run migrate -w api` and the root `migrate` script. Make `global-setup.ts` run `migrateToLatest` after the schema rebuild. Add spawned smoke tests:
  - "npm run migrate against the test database prints No pending migrations";
  - "npm run migrate with DATABASE_URL on a closed port exits 1 without the password".

  Verify the tests pass. Document in `api/README.md` how to add a migration and when a migration is frozen (design §4).
- [x] 3.3 Start with failing tests in `api/src/db/schema.test.ts` for the posts table. First add `0001-create-posts.ts` with the columns only. Global setup rebuilds the test schema every run, so the full migration replaces this first version on the next run (design §8). Don't run `npm run migrate` against `mandrii` until 3.5. Tests:
  - Each scenario of the posts spec's "Stored post rules", including "Valid values pass the database rules" with the S-free title "Hello". Each rejection asserts its constraint name.
  - A duplicate slug fails with `23505` and `posts_slug_key`.
  - Each scenario of the `database` spec's "Ids are assigned by the database".
  - A whitespace check (design §3): for each listed space-like character, a title made only of it is never rejected by the database when the API's title pattern accepts it. Note in the test which characters only the API rejects; those are expected, since the API is the precise check.
  - `posts_public_list_idx` exists in `pg_indexes` with `WHERE (status = 'published'::text)`.

  Then add the constraints, writing `\\S` in the TypeScript source, and the index (design §3). Verify the tests pass. Change one `\\S` to `\S`, watch the "Hello" test fail, then revert.
- [x] 3.4 Start with failing tests in `schema.test.ts` for each scenario of the `tags` spec, plus a stored tag named "Go" (no S). First add `0002-create-tags.ts` and `0003-create-post-tags.ts` without constraints, the case-insensitive name index, foreign keys or `post_tags_tag_id_idx`. Then add them (design §3). Verify the tests pass, including that `post_tags_tag_id_idx` exists.
- [x] 3.5 Start with failing tests in `schema.test.ts`:
  - each scenario of the `contact-messages` spec, plus a stored message "Hi";
  - "`delete_after` is 4320 hours after `created_at` with the session time zone set to Europe/London across a daylight-saving change", using `SET TIME ZONE` and a `created_at` in March;
  - "one notification sent", as a query using the unsent index's condition;
  - "found regardless of case", as a query on `lower(email) = lower($1)`;
  - the existence and definitions of the three contact indexes.

  First add `0004-create-contact-messages.ts` without constraints, the `delete_after` default or indexes. Then add them (design §3). Verify the tests pass, and that `npm run migrate` against `mandrii` applies all four migrations.

## 4. Posts API rules

- [x] 4.1 Start with failing tests in `posts.test.ts`, still on today's in-memory store:
  - "POST with a title containing U+0000 gives 400 naming title, and no post is created";
  - "PATCH with a body containing U+0000 gives 400 naming body, and the post is unchanged";
  - "a slug containing U+0000 gives 400 naming slug".

  The first two get 201 and 200 today. The slug test passes already, because the slug pattern excludes NUL. Prove it can fail by loosening the slug pattern, then revert. Add the NUL rule to the title and body patterns, and its readable message in `problem.ts` (design §3). Change `PostResponse.status` to the two-value `enum` (design §6), and widen `Post.status`. Verify the tests pass and the README's field rules mention NUL.

## 5. Posts in Postgres

- [x] 5.1 Add `createPostgresPostStore(db)` (design §6) with methods that return empty or wrong results. Switch `posts.test.ts` from the in-memory store to the test store, with `resetDatabase()` in `beforeEach`. The existing create, read and list tests now fail by assertion. Add failing tests:
  - "GET with ids abc, an uppercase UUID and a 37-character string gives 404 and writes no error-level log";
  - "a post created through one app is returned by a second app on the same database" (restart);
  - "list orders by creation even for posts created in one transaction";
  - "a stored published post is returned with status published, and a draft with status draft".

  Implement `create`, `get` and `list`. Verify the tests pass. Prove that tests which passed before the implementation can fail, by breaking `get`, then revert.
- [x] 5.2 With the PATCH and DELETE tests from `posts.test.ts` now on the test store (failing by assertion), add failing tests:
  - "two creates with the same slug at once: one 201, one 409, one post stored";
  - "two PATCHes giving two posts the same slug at once: one 409";
  - "PATCH keeps the post's own slug: 200".

  Implement `update` and `remove` with the `23505` mapping. Verify the tests pass. Then replace the mapping with a slug lookup before the insert, watch the concurrent test fail, and revert.

## 6. Configuration, startup and shutdown

- [x] 6.1 Start with failing tests in `config.test.ts`:
  - "DATABASE_URL is required in development, test and production";
  - "mysql://mandrii:s3cret@… is rejected naming DATABASE_URL, without s3cret in the message";
  - "a value that isn't a URL is rejected without being quoted";
  - "postgres:// and postgresql:// are accepted".

  Add `databaseUrl` to `readConfig` (design §9). In the same task, pass the test database URL as `DATABASE_URL` in every spawned environment in `server.test.ts`, and update the config tests whose valid-config assertions change, because the spec now requires `DATABASE_URL`. Verify all tests pass, including the existing server tests, and the README's configuration table lists `DATABASE_URL`.
- [x] 6.2 Start with failing tests in `server.test.ts`:
  - "DATABASE_URL naming a closed port exits 1 within 10 s, logs database unreachable, and nothing listens";
  - "a wrong password wrong-s3cret exits 1, and neither stdout nor stderr contains wrong-s3cret";
  - "with a valid DATABASE_URL, a post created through the spawned server is in the test database".

  Wire into `server.ts` (design §9):
  - `createDatabase`;
  - the `SELECT 1` check;
  - the pool-error log;
  - the Postgres store.

  Add `--env-file-if-exists=../.env` to the `dev` script. Verify the tests pass, and that `npm run dev` with `.env` serves `GET /posts`.
- [x] 6.3 Start with a failing test in `shutdown.test.ts`: "during close a slow request still queries the database, and after close the pool is ended". Use a test app with a slow route that queries after a delay, the `server.ts` hook extracted as `closeDatabaseOnClose(app, db)`, and a check that a query after close rejects. Begin with the hook doing nothing. Verify the test passes and the README's Stopping section mentions closing database connections.

## 7. One store

- [x] 7.1 Refactor, keeping assertions: delete the in-memory store and its options, and make `store` required in `buildApp`. Switch the `problem`, `request-id`, `logging` and `health` tests to the test store, keeping the stubs (`leakyStore`, a throwing store) where a test needs a misbehaving store. Verify:
  - the checks pass;
  - `grep -rniE "in-?memory|createInMemoryPostStore|InMemoryPostStoreOptions"` over `api/`, `README.md`, `docs/` and `openspec/specs/` finds nothing stale;
  - the first line of `api/README.md` no longer says posts live in memory.
- [x] 7.2 Start with failing tests in `posts.test.ts` and `health.test.ts`:
  - "GET /posts with a database that never answers gives 500 problem+json within 10 s";
  - "GET /posts while another connection holds an ACCESS EXCLUSIVE lock on posts gives 500 once statementTimeout passes", using a short timeout;
  - "after pg_terminate_backend ends every mandrii-api session, the next GET /posts gives 200";
  - "GET /health with a database that never answers responds 200 within 1 s".

  If any passes at once, prove it can fail by removing the setting it relies on from `createDatabase` (the timeouts, or the pool-error handler), then revert. Verify the tests pass.

## 8. Logs

- [x] 8.1 Start with failing tests in `logging.test.ts`:
  - "a 500 caused by a rejected contact_messages row holding ann@example.com logs code 23514 and the constraint name, and no line contains ann@example.com", using a stub store whose method runs that insert;
  - "a 409 slug clash writes no line containing Key (slug)=".

  Add the `err.detail`, `err.where` and `err.internalQuery` redact paths (design §10). Verify the tests pass and the README's Logs section mentions it.

## 9. CI and dependency updates

- [x] 9.1 Add the `docker compose up -d --wait --wait-timeout 120 postgres` step and the `POSTGRES_PASSWORD` and `TEST_DATABASE_URL` variables to the `checks` job (design §12). Add the `docker-compose` Dependabot entry with the `compose-minor-patch` group (`update-types: [minor, patch]`) and the ignore rule for `postgres` majors. Verify:
  - locally, `POSTGRES_PASSWORD=ci docker compose up -d --wait --wait-timeout 120 postgres` on a fresh volume, followed by `npm test`, passes;
  - after pushing the branch, the CI log shows the database healthy, the migrations applied and the tests passing;
  - GitHub's Dependabot page lists the `docker-compose` ecosystem without errors.

## 10. Integration check

- [x] 10.1 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate add-database --strict`. Then do a live run on a fresh volume:
  1. `docker compose down -v`, then `docker compose up -d --wait`.
  2. `npm run migrate` prints the four migrations.
  3. Start `npm run dev`, create a post with `curl`, stop the server with Ctrl+C and check it exits 0, then start it again. `GET /posts/{id}` still returns the post.
  4. Restart the database container while the API runs. The next `GET /posts` gives 200.
  5. `psql` shows the row, and `\d posts` matches design §3.

  Paste the output into the task notes.

## 11. Code review fixes

- [x] 11.1 Test database guard: reject every query parameter except `sslmode` (pg lets `host`, `port` and `options` override the URL), decode the name as pg does and return a normal error for malformed encoding, and confirm `current_database()` on the same connection before dropping anything. Setup errors say "can't reach" only for connection failures. Start with failing tests for `?host=`, `?port=`, `?options=`, malformed encoding, a mismatched `current_database()` (nothing dropped) and the setup messages.
- [x] 11.2 A signal during the startup database check: shutdown and startup share state, so the process skips the "database unreachable" line, closes the pool once and exits 0. Start with a failing spawned-process test against a silent database server.
- [x] 11.3 A connection that stops answering mid-query is discarded, not returned to the pool. Start with a failing test through a TCP proxy that freezes an established connection: after the timeout, the next query on a one-connection pool succeeds once the proxy recovers.
- [x] 11.4 Smaller fixes: a pool `error` listener on the migration connection, `docker compose logs postgres` when CI fails, the API pool's default limits asserted directly, the `.env.example` note on special characters (including `$`), and the misplaced comment in `logging.ts`. Each code change starts with a failing test.
- [x] 11.5 Second review: compare DATABASE_URL with the test target by where pg would connect (its query string can override host and port), and name the error code when a setup error has an empty message (Node's AggregateError). Start with failing tests for app-side `?host=` and `?port=` overrides in both directions and for an empty-message ECONNREFUSED.

## Workflow follow-up

- 9.1 done on PR #16: CI run 52015356987 on c0545ae pulled postgres:18.7, reported it Healthy and passed 311 tests. Dependabot reads its config from main, so check its page lists the docker-compose ecosystem without errors after the merge.
- Request code review (`requesting-code-review`) on the branch's commits and fix findings test-first.
- Archive the change (`openspec-archive-change`), so the spec updates merge with the code.
- Finish the branch (`finishing-a-development-branch`): push `change/add-database` and open a pull request.
