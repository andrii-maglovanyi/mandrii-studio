# Design

## Context

See proposal.md for why. Current state on `main` (940be37):

- `api/src/posts/store.ts` defines the `PostStore` interface (`list`, `get`, `create`, `update`, `remove`) and `createInMemoryPostStore`. `buildApp` falls back to the in-memory store when no `store` is passed.
- Five test files call `buildApp()` without a store (`posts`, `problem`, `request-id`, `logging`, `health`). `posts.test.ts` also has a `leakyStore()` stub that returns an extra field, to prove the response schema drops it.
- `server.test.ts` spawns `server.ts` with only `PATH` and the variables each test passes.
- `config.ts` checks `NODE_ENV`, `PORT`, `HOST` and `LOG_LEVEL` and reports every problem at once. Error messages quote the bad value (`got "abc"`).
- `logging.ts` censors credential headers with pino `redact` paths.
- The suite has 165 tests. It runs in about 6 s with files in parallel and 8 s one file at a time (measured).

Behaviour this design relies on, checked in this session:

- **Postgres 18 image** ([Docker Hub](https://hub.docker.com/_/postgres)):
  - `PGDATA` is `/var/lib/postgresql/18/docker`, and the declared volume is `/var/lib/postgresql`.
  - Scripts in `/docker-entrypoint-initdb.d` run only when the data directory is empty. They run as `POSTGRES_USER`, against a temporary server that listens only on the Unix socket.
  - `POSTGRES_USER` is created as a superuser.
  - The tag `18.7` exists.
- **Postgres 18 has `uuidv7()`** built in ([docs](https://www.postgresql.org/docs/18/functions-uuid.html)).
- **Kysely 0.29.10** (read from its source):
  - `Migrator` takes a database lock. On Postgres it runs a whole `migrateToLatest` batch in one transaction, unless `disableTransactions` is set.
  - It fails when an applied migration is missing, or when a pending one sorts before an applied one (`allowUnorderedMigrations` defaults to false).
  - It records migration names only, not file contents. An edited migration that was already applied is never run again.
  - `down` is optional.
  - The `sql` tag builds the query from the template's cooked strings. So `` sql`title ~ '\S'` `` sends `title ~ 'S'` to Postgres: JavaScript turns the unknown escape `\S` into `S` (checked with Node). Migration source must write `\\S`.
- **Postgres `text` can't store the NUL character (U+0000)** ([character types](https://www.postgresql.org/docs/18/datatype-character.html)). The API's schemas allow it today, so a title with `\u0000` would pass validation and fail in the database with a 500.
- **`pg_isready` reports whether the server accepts connections.** It doesn't need valid credentials or an existing database ([docs](https://www.postgresql.org/docs/18/app-pg-isready.html)), so it can't show that `mandrii_test` exists.
- **`pg-pool`:**
  - It emits `'error'` when an idle connection fails, and Node crashes on an unhandled `'error'` event.
  - With `connectionTimeoutMillis` unset, it waits for a connection forever.
- **`tsx` passes Node's `--env-file-if-exists`** through to Node (tried; a missing file prints a warning and continues).
- **Dependabot supports the `docker-compose` ecosystem** ([options reference](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference)).
- **Docker Desktop is installed** on the development machine.

## Goals / Non-Goals

**Goals:**
- One store implementation, tested against real Postgres.
- The database enforces every rule the app enforces, so a bug or a manual `psql` edit can't store a post the API would reject.
- The same `compose.yaml` runs the database locally and in CI.
- Nothing can print the database password.

**Non-Goals:**
- No change to the posts API: same routes, status codes and bodies.
- No query code for tags or contact messages. Their tables are tested with SQL in tests.

## How the pieces fit (the concepts this change teaches)

**Migrations.** A migration is a small, numbered script that changes the schema one step. The database records which ones it has run, in a `kysely_migration` table. Every database, whether a developer's, CI's or production, gets to the same schema by running the same scripts in the same order. That's why an applied migration is never edited. Production has already run the old version, so an edit would only reach new databases, and the two would drift apart. A fix is always a new migration.

**Constraints as the last line of defence.** The API validates input first and gives good error messages. The database checks the same rules again, so nothing else can store bad data: not a bug in a later endpoint, not a script, not a manual `UPDATE`. The app's messages are for people. The database's checks are a guarantee.

**A connection pool.** Opening a Postgres connection costs a network round trip, a login and a server process. A pool keeps a few connections open and lends them out for each query. It needs limits: how long to wait for a connection, how long a query may run, and what happens when an idle connection dies.

**A separate test database.** Tests empty tables before each test. Pointing them at the development database would wipe the data you're looking at, and pointing them at production would be a disaster. So tests read their own variable, and refuse to run against a database whose name doesn't end in `_test`.

## Decisions

### 1. PostgreSQL 18.7 from the official image

- **18 over 19.** 19.0 came out on 2026-11-19. None of its new features matter at blog scale (`REPACK`, plan advice, replication changes). 18 is at its seventh bug-fix release, and managed hosts usually offer a new major months after release. The feature we need, `uuidv7()`, is in 18. Moving to 19 later is a `pg_dump` and restore of a small database.
- **Pinned to `18.7`, not `18`.** CI and every developer run the same version, and Dependabot proposes each minor update as a pull request (decision 12). A floating `18` changes under you on the next `docker compose pull`. A digest pin was rejected: it's reproducible, but the image is rebuilt for OS patches, so the digest churns weekly for no visible change.
- **Alternative: SQLite.** No server and one file. Rejected: production should run what development runs, and Postgres gives partial indexes, `uuidv7()`, real concurrency and managed hosting options.

### 2. Kysely and `pg`, with hand-written table types

- Kysely builds SQL from typed TypeScript and checks column names and types at compile time. The SQL stays visible, which fits the learning goal (see the comparison with Drizzle in the proposal).
- `pg` is the driver Kysely's built-in `PostgresDialect` uses.
- **Table types are written by hand** in `api/src/db/types.ts`, one interface per table. Columns with defaults use `Generated<T>`. All four tables are typed, because tests insert into them. `kysely-codegen` would generate them from the live database. Not worth a dependency for four small tables: the store tests run against the real schema, so a wrong type fails a test or the typecheck.
- **No `CamelCasePlugin`.** The store maps each row to the API shape in one function (`created_at` → `createdAt`, `Date` → ISO string). That mapping is needed anyway for dates, and it keeps raw `sql` fragments and table types using the same names as the database.

### 3. Schema

The SQL below is what the migrations run.

- **Constraints are named** so the store can recognise them in errors (decision 6).
- **Rules the app also has are copied into the migration, not imported.** Kysely's docs say migrations must be "frozen in time": a migration that imports `schemas.ts` would change meaning when `schemas.ts` changes.
- **In the TypeScript migration files, every `\S` is written `\\S`** (see Context). The SQL below shows what Postgres receives. Positive tests store values with no letter S (title "Hello", tag name "Go", message "Hi"). Without them, a constraint corrupted to "contains an S" would pass every rejection test and still reject real input.

```sql
-- 0001-create-posts
CREATE TABLE posts (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  slug         text NOT NULL,
  title        text NOT NULL,
  body         text NOT NULL DEFAULT '',
  status       text NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT posts_slug_key UNIQUE (slug),
  CONSTRAINT posts_slug_format CHECK (char_length(slug) <= 100 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT posts_title_format CHECK (char_length(title) <= 200 AND title ~ '\S'),
  CONSTRAINT posts_body_length CHECK (char_length(body) <= 100000),
  CONSTRAINT posts_status_valid CHECK (status IN ('draft', 'published')),
  CONSTRAINT posts_published_has_date CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX posts_public_list_idx ON posts (published_at DESC) WHERE status = 'published';

-- 0002-create-tags
CREATE TABLE tags (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  slug       text NOT NULL,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tags_slug_key UNIQUE (slug),
  CONSTRAINT tags_slug_format CHECK (char_length(slug) <= 100 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT tags_name_format CHECK (char_length(name) <= 50 AND name ~ '\S')
);
CREATE UNIQUE INDEX tags_name_lower_key ON tags (lower(name));

-- 0003-create-post-tags
CREATE TABLE post_tags (
  post_id uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  tag_id  uuid NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);
CREATE INDEX post_tags_tag_id_idx ON post_tags (tag_id);

-- 0004-create-contact-messages
CREATE TABLE contact_messages (
  id               uuid PRIMARY KEY DEFAULT uuidv7(),
  name             text NOT NULL,
  email            text NOT NULL,
  message          text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  delete_after     timestamptz NOT NULL DEFAULT now() + interval '4320 hours',
  emailed_at       timestamptz,
  telegram_sent_at timestamptz,
  CONSTRAINT contact_messages_name_format CHECK (char_length(name) <= 100 AND name ~ '\S'),
  CONSTRAINT contact_messages_email_length CHECK (char_length(email) BETWEEN 1 AND 254),
  CONSTRAINT contact_messages_message_format CHECK (char_length(message) <= 5000 AND message ~ '\S')
);
CREATE INDEX contact_messages_email_lower_idx ON contact_messages (lower(email));
CREATE INDEX contact_messages_delete_after_idx ON contact_messages (delete_after);
CREATE INDEX contact_messages_unsent_idx ON contact_messages (created_at)
  WHERE emailed_at IS NULL OR telegram_sent_at IS NULL;
```

Why each choice:

- **`uuid` with `DEFAULT uuidv7()`.** Ids are unique and can't be guessed from each other. They don't reveal how many rows exist, and they're time-ordered, so new rows go at the end of the primary-key index like a sequence. The timestamp inside is readable, but `createdAt` is already public. `bigint` identity was rejected: sequential ids let anyone guess the next draft's URL and count the posts. UUIDv4 was rejected because random ids scatter inserts across the index. The API already returns UUIDs, so clients see the same id format.
- **`text` with `CHECK`, not `varchar(n)`.** A length limit is a rule, and a named `CHECK` says which rule failed. Changing it is a quick constraint swap, while changing a column type can rewrite the table. This is the Postgres wiki's advice ([Don't Do This](https://wiki.postgresql.org/wiki/Don't_Do_This#Don.27t_use_varchar.28n.29_by_default)).
- **The database must never reject what the API accepts.** If it did, a valid request would get a 500. Three places where they could disagree:
  - **Length.** `char_length` counts code points, and Fastify's Ajv does too, so "200 characters" means the same in both.
  - **Whitespace.** JavaScript's `\S` and Postgres's `\S` use different lists of space characters. Postgres asks the C library for the database's locale (`en_US.utf8` in the image). A schema test inserts a title made of each character in a list of Unicode space-like characters (U+0085, U+00A0, U+1680, U+180E, U+2000–U+200B, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF). It checks that the database never rejects a title that the API's pattern accepts. If the test finds one, the database check is loosened to match. The app is the precise check, and the database is the backstop.
  - **NUL.** The API's patterns now reject U+0000 in `title`, `slug` and `body`, with a 400 naming the field (posts spec, "Post field rules"). This is checked at validation, rather than by mapping Postgres error `22021` after the request has reached storage. The title pattern becomes `^[^\u0000]*[^\s\u0000][^\u0000]*$`: at least one visible character and no NUL. The body pattern becomes `^[^\u0000]*$`. The slug pattern already excludes NUL. The readable messages in `problem.ts` gain the NUL case. The tag and contact endpoints will need the same rule when they're built.
- **`delete_after` defaults to `now() + interval '4320 hours'`, not `'180 days'`.** Adding days to a `timestamptz` follows the session time zone's calendar, so across a daylight-saving change "180 days" is an hour more or less than 4320 hours. Hours are exact whatever the time zone. Nothing deletes messages yet; the column only records the date for the cleanup job.
- **`status` as `text` with a `CHECK`, not a Postgres enum.** You can't remove a value from an enum without recreating the type. Replacing a `CHECK` is a one-line migration.
- **`timestamptz` everywhere.** It stores an absolute instant. Plain `timestamp` drops the time zone and breaks when the server's zone changes (also from Don't Do This).
- **The database clock sets every timestamp.** `created_at` and `updated_at` default to `now()`, and `update` sets `updated_at = now()`. `now()` is fixed for the whole transaction, so a new post has `createdAt` equal to `updatedAt`, as the posts spec requires. One clock means no skew between API instances. The in-memory store's injectable `now` goes away; tests check order and equality, not exact times.
- **`posts_published_has_date`** only constrains published posts. A post that is unpublished and republished keeps its original date.
- **Partial index `posts_public_list_idx`.** The public list will query `WHERE status = 'published' ORDER BY published_at DESC`. Limiting the index to published rows keeps it small, and it matches that query exactly. A composite `(status, published_at DESC)` index would also index drafts, which that query never reads.
- **`tags_name_lower_key`** makes "Machine Learning" and "machine learning" one tag.
- **`post_tags`:**
  - The composite primary key forbids duplicate links, and its index serves "tags of this post".
  - `post_tags_tag_id_idx` serves "posts with this tag", since a composite index helps only queries on its leading column.
  - `ON DELETE CASCADE` on both foreign keys, because a link means nothing without both ends.
  - The 5-tags-per-post limit stays in the app (out of scope here). A `CHECK` sees one row at a time and can't count a post's links. When it's built, the app will lock the post row (`SELECT … FOR UPDATE`) before counting, so two requests can't both see 4 tags.
- **Contact email stored as typed and indexed by `lower(email)`.** You reply to the exact address given, and "delete my data" still finds every message whatever the case. Lowercasing before storing would change the visitor's address, and the part before the `@` can be case-sensitive by the standard. Email format is checked by the app when the form endpoint exists. A strict regex in a `CHECK` rejects real addresses. 254 is the longest address SMTP allows.
- **`contact_messages_unsent_idx`** covers the retry job's query, `WHERE emailed_at IS NULL OR telegram_sent_at IS NULL ORDER BY created_at`. Once both notifications are sent, the row drops out of the index, so the index stays as small as the backlog of unsent messages. `contact_messages_delete_after_idx` serves the cleanup job's `WHERE delete_after < now()`.
- **One migration per table**, so a failed migration points at one table. Names are a zero-padded sequence (`0001-create-posts.ts`). Kysely's docs suggest date prefixes, which avoid clashes when several people add migrations on parallel branches. With one developer that can't happen, and a sequence shows the order at a glance.
- **Raw SQL in migrations** (Kysely's `sql` tag, one statement per call). Kysely's schema builder can express all of this, but the DDL reads more clearly as SQL, and the SQL is what you'd learn and debug with `psql`.

### 4. Migration runner and `npm run migrate`

- **`api/src/db/migrate.ts`** exports `migrateToLatest(db, { folder, migrationTableSchema })`. It wraps Kysely's `Migrator` and `FileMigrationProvider`, and returns the applied names or the error. `folder` defaults to `api/src/db/migrations`, and `migrationTableSchema` defaults to `public`.
- **`api/src/db/migrate-command.ts`** exports `runMigrateCommand({ databaseUrl, folder?, migrationTableSchema?, write })`, which resolves to an exit code (0 or 1). It:
  - opens a migration connection (decision 5), not the API's;
  - runs `migrateToLatest`;
  - writes each applied name, or "No pending migrations", through `write`;
  - on failure, writes the failed migration's name and the error message;
  - always closes the connection.

  `folder` and `migrationTableSchema` exist for tests only. The command line has no flags for them, so production always uses the defaults.
- **`api/src/db/migrate-main.ts`** is the whole entry point: it reads `DATABASE_URL`, calls `runMigrateCommand` with `process.stdout.write`, and sets `process.exitCode`. A missing or invalid `DATABASE_URL` uses the same message as the API's config check, and never prints the value. `npm run migrate -w api` runs `tsx --env-file-if-exists=../.env src/db/migrate-main.ts`, so locally the URL comes from `.env`. The root `npm run migrate` delegates to it.
- **Tests:**
  - `migrate.test.ts` and `migrate-command.test.ts` call the functions in-process with fixture folders and a throwaway `migrator_test` schema. That keeps fixture names out of the real `kysely_migration` table, so the "applied migration missing" check can't misfire.
  - One spawned smoke test runs `npm run migrate` against the test database and expects "No pending migrations", since global setup has just migrated it. A second spawned test points it at a closed port and checks exit code 1 and that the password is absent.
- **When "never edit" applies.** A migration is frozen once it has been applied to a database other than the throwaway test database, or merged to `main`. The test database is rebuilt from empty on every run (decision 8), so editing a migration that's still on your branch is safe until then. The rule is documented, not enforced: Kysely doesn't store checksums. Adding checksum checks would mean more code for a mistake that one developer is unlikely to make.
- **Forward-only, no `down`.** A `down` that's never run in production is untested code that drops tables. Production fixes are new migrations. Locally, start over with `docker compose down -v`. Rails, Django and Flyway all work forward-only in practice. Flyway's free edition has no undo at all.
- **A separate step, never at API startup.** Twelve-Factor calls this an admin process ([XII](https://12factor.net/admin-processes)). Heroku's release phase and Fly's `release_command` do the same thing: the migration runs once, before the new version starts. Kysely's lock makes concurrent runs safe, but a slow migration at startup would also delay every instance's health check.
- **Atomic.** The whole batch is one transaction (see Context). If migration 3 of 4 fails, 1 and 2 are rolled back too. Later operations that can't run in a transaction, such as `CREATE INDEX CONCURRENTLY`, will need `disableTransactions` for that run. That's for a future change on a large table.
- **Tests of the runner** check order, the "nothing pending" case, rollback of a failed batch, and refusal on a missing or out-of-order migration. Then they drop the `migrator_test` schema. The real migrations are tested by the schema tests (decision 8).

### 5. Connection settings

`api/src/db/database.ts` exports two constructors over a `pg.Pool`. Both return a `Kysely<Database>`. The API and migrations need different limits, so neither borrows the other's settings.

**`createDatabase(url, { onPoolError, ...overrides })`, for the API:**

| Setting | Value | Why |
|---|---|---|
| `max` | 10 (pg's default) | Plenty for one instance. Managed Postgres plans often allow only 20 to 100 connections in total. |
| `connectionTimeoutMillis` | 3000 | pg's default is to wait forever, so an unreachable database would hang every request. |
| `statement_timeout` | 5000 | The server cancels a runaway query. It stays below the 10 s shutdown deadline, so a slow query can't hold up shutdown. |
| `query_timeout` | 6000 | Client-side timer for a connection that died silently, where the server can't cancel anything. |
| `application_name` | `mandrii-api` | Shows in `pg_stat_activity`, so you can tell the API's sessions from your GUI's. |

How the limits add up to the posts spec's 10-second bound:
- Unreachable database: about 3 s (the connection wait).
- Slow query: about 5 s (statement timeout).
- Worst case, a slow connection followed by a dead one: 3 + 6 = 9 s.

Each case leaves a margin under 10 s.

**`createMigrationDatabase(url)`, for `npm run migrate`:**

| Setting | Value | Why |
|---|---|---|
| `max` | 1 | Migrations run one at a time. |
| `connectionTimeoutMillis` | 3000 | Fail fast when the database is unreachable. |
| `statement_timeout` | 0 (none) | A large index build or table rewrite can legitimately take minutes. |
| `lock_timeout` | 5000 | Waiting for a lock the API holds would queue every API query behind the migration. Failing after 5 s and retrying later is safer. This is common migration practice, for example GitLab's and the strong_migrations gem's. |
| `application_name` | `mandrii-migrate` | Distinguishes it from API sessions. |

- **Pool errors are logged, not fatal.** The API pool's `'error'` event goes to `onPoolError`, which `server.ts` points at `app.log.error`. An idle connection dropped by a database restart then becomes a log line, and the pool opens a new connection on the next query. The posts spec's "Database comes back" scenario tests this end to end: restart through `pg_terminate_backend` of every API session, then the next `GET /posts` gets 200.
- **A query that times out client side drops its connection** (review finding). On `query_timeout`, pg 8.23 reports "Query read timeout" but leaves the hung query active on that connection, and the pool hands the connection out again, so later queries queue behind it. The pool uses a small `pg.Client` subclass whose `query` calls `end()` after that error. With a query still active, `end()` destroys the socket, and pg-pool discards an ending client on release. Kysely's `inflightQueryAbortStrategy: 'kill session'` was considered and rejected for this: it only applies to queries given an `AbortSignal`, so every store call would need one. It also ends the session from the server side through a second connection, which doesn't help when the network to the client has gone silent. A test runs a one-connection pool through a TCP proxy that stops forwarding: after the timeout, the next query succeeds on a new connection.
- **Timeouts are options** so tests can use short ones.
- **The migration limits are tested** with a fixture migration that stores `current_setting('statement_timeout')` and `current_setting('lock_timeout')` in a table. The test expects `0` and `5s`. That proves the database spec's "Long migration" scenario without a test that sleeps for 5 seconds.

### 6. Postgres post store

`api/src/posts/postgres-store.ts` exports `createPostgresPostStore(db)`, which implements `PostStore`:

- **Ids are checked before querying.** Anything that isn't a lowercase canonical UUID (`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`) gets `not_found` without touching the database. Otherwise Postgres rejects `abc` with error `22P02`, which would become a 500. The spec says any unknown id in any format is a 404. Uppercase is refused too: ids are opaque strings, and the API only ever hands out lowercase ones.
- **Slug clashes come from the database, not a lookup first.** `create` and `update` catch error `23505` with constraint `posts_slug_key` and return `slug_taken`. A lookup-then-insert can race: two requests both see the slug free and one then fails with a 500. Mapping the unique violation makes the posts spec's "two creates at once" scenario hold. Other errors are rethrown and become 500.
- **Every write is a single statement with `RETURNING`.** `update` sets only the fields sent, plus `updated_at = now()`. No row returned means `not_found`. `remove` uses `DELETE … RETURNING id`.
- **List order is `ORDER BY created_at, id`.** `id` breaks ties between posts created in the same transaction or microsecond.
- **`Post.status` becomes `'draft' | 'published'`.** The column allows both, so a published row (written by a later change or by `psql`) is returned as `"published"`. The posts spec's "Post representation" is updated to match, and `POST /posts` still only creates drafts.
  - **The response schema lists the two values:** `{ type: 'string', enum: ['draft', 'published'] }`, written with TypeBox. It documents the contract for the future OpenAPI file. It doesn't change what's sent: Fastify's serializer writes a string field as given and doesn't check `enum`. The database `CHECK` is what guarantees the value.
  - **`const` and a union of literals stay out.** The note in `schemas.ts` explains why for `const`: the serializer writes the constant whatever the handler returned. A union of literals compiles to `anyOf` with `const` branches, which brings the same risk back.
  - **A route test reads one stored draft and one stored published post,** and checks that each comes back with its own status.

### 7. One store, real database in tests

- **The in-memory store and `InMemoryPostStoreOptions` are deleted, and `buildApp` requires `store`.** Two stores meant two implementations of slug uniqueness, ordering and not-found handling, and a passing test proved only the fake. Removal is checked broadly: imports, README, the design notes in `app.ts`, and the test helpers.
- **Every test that builds the app uses the Postgres store** on the test database, through `api/src/testing/database.ts`:
  - `testDatabase()` returns one shared `Kysely` per test file;
  - `resetDatabase()` runs `TRUNCATE posts, tags, post_tags, contact_messages`;
  - `testStore()` returns the store.

  Files that write call `resetDatabase()` in `beforeEach`. One code path is simpler than deciding, file by file, which tests may use a stub.
- **Stubs stay only where a test needs a store to misbehave.** `leakyStore()` returns an extra field, and a store that throws proves the 500 path. They're object literals in the test, not a second implementation.
- **Test files run one at a time** (`fileParallelism: false` in a new `api/vitest.config.ts`), because they share one database and `TRUNCATE` in one file would wipe another's rows. Cost: about 2 s (measured). Rejected alternatives:
  - a database per worker, cloned from a template: fast, but more setup code;
  - wrapping each test in a rolled-back transaction: it doesn't work for requests that go through the pool, or for spawned server processes.

### 8. Test database setup

- **`api/src/testing/global-setup.ts`** is Vitest's `globalSetup`:
  1. **It reads only `TEST_DATABASE_URL`.** The value comes from the real environment (CI), or failing that from `../.env`, parsed with Node's `util.parseEnv`. It doesn't use `process.loadEnvFile`, which would put every `.env` variable, `DATABASE_URL` included, into the environment the test workers inherit.
  2. **It checks the URL** with `checkTestDatabaseUrl(testUrl, appUrl)`, a pure function with its own unit tests. The check fails when:
     - the URL is unset or isn't a URL;
     - the database name doesn't end in `_test`;
     - the host isn't loopback (`127.0.0.1`, `::1` or `localhost`), including a Unix socket path or an empty host;
     - the query string holds anything but `sslmode` (review finding: pg reads `host`, `port` and `options` from the query string, and they win over the URL's own host and port);
     - it names the same host, port and database as `DATABASE_URL`, when that is set in the environment. Both URLs are compared by where pg would really connect, read from `pg.Client`'s own parsing, because `DATABASE_URL` may carry `?host=` or `?port=` (second review finding).

     Messages never quote either value.
  3. **It deletes `process.env.DATABASE_URL`,** so no test code can read it by accident. The only code that reads `DATABASE_URL` is `server.ts` and `migrate-main.ts`. Tests spawn those with an explicit environment.
  4. **It rebuilds the schema:** on one connection, it first checks that `current_database()` is the name the URL check approved, then runs `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`, then `migrateToLatest`. The first check reads the URL and this one reads the server, so a URL that connects somewhere unexpected still gets no DROP. Every run migrates from empty, which proves the migrations work from zero. It also makes a migration you're still editing on your branch take effect. This is how Rails prepares its test database (`db:test:prepare`).
  5. **It hands the URL to the tests** with Vitest's `provide`, and tests read it with `inject`.

  If the database is unreachable, it fails with "start it with `docker compose up -d --wait`". If `mandrii_test` doesn't exist, it says so, and that the volume predates the init script.
- **Schema tests** (`api/src/db/schema.test.ts`) insert rows with SQL. They assert the error code and constraint name for each rule in the `database`, `posts`, `tags` and `contact-messages` specs, for example `23514` and `posts_published_has_date`. They also check that each index exists in `pg_indexes` with its definition, since an index has no visible behaviour to test otherwise.
- **`server.test.ts`** passes the test URL as `DATABASE_URL` to spawned servers.

### 9. Configuration, startup check and shutdown

- **`readConfig` adds `databaseUrl`.** It's required in every mode, parsed with `new URL()`, and must use `postgres:` or `postgresql:`. Its messages never quote the value: "DATABASE_URL is required." and "DATABASE_URL must be a postgres:// or postgresql:// URL." Every other variable keeps quoting its bad value. A development default was rejected, because it would put a password in the code.
- **`server.ts` startup order:** check config → build logger and app → `createDatabase` → `SELECT 1` → listen.
  - If the `SELECT 1` fails, it logs `database unreachable` with the error, destroys the pool, and exits 1.
  - A signal during the check is a normal shutdown, not a failure (review finding). The signal handler is registered before the check, and startup asks it whether shutdown has begun before logging, listening or exiting. Shutdown then closes the pool and exits 0.
  - pg's error messages hold the host, port and user, never the password, for example `password authentication failed for user "mandrii"` or `connect ECONNREFUSED 127.0.0.1:5432`. A test asserts the password never appears.
  - Failing fast follows the same reasoning as the config check: a deploy with a wrong URL fails at start, not on the first visitor's request.
- **Shutdown:** `server.ts` adds an `onClose` hook that calls `db.destroy()`. Fastify runs `onClose` after the listener has closed and requests in flight have finished, so no request loses its connection. The existing 10 s deadline still applies if closing hangs. The pool belongs to `server.ts` and is passed into the store, so `app.close()` in tests doesn't close the shared test pool.
- **Scripts:** `dev` becomes `tsx watch --env-file-if-exists=../.env src/server.ts`. `start` keeps reading only the real environment, as production will. Node's env-file loading never overrides a variable that's already set.
- **`/health` doesn't query the database.** A liveness check that fails while the database is down makes the host restart a healthy API, which doesn't fix anything. A readiness check that includes the database belongs to the deploy change.

### 10. Database errors in logs

pg's `DatabaseError` carries `detail`, `where` and `internalQuery`. These hold row values (`Key (slug)=(hello) already exists.`, `Failing row contains (…, ann@example.com, …)`) and SQL text. pino's error serializer copies them into the log.

`logging.ts` adds `err.detail`, `err.where` and `err.internalQuery` to the existing `redact` paths, with the same `[Redacted]` censor. `message`, `code`, `constraint`, `table` and `column` stay, and they're enough to debug. This reuses the redaction mechanism that's already tested, adds no dependency, and covers every store, not just posts. A custom error serializer was rejected: replacing Fastify's would mean rewriting pino's handling of `type`, `stack` and `cause`.

### 11. Compose

`compose.yaml` at the repo root:

```yaml
name: mandrii-studio
services:
  postgres:
    image: postgres:18.7
    environment:
      POSTGRES_USER: mandrii
      POSTGRES_DB: mandrii
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env (see .env.example)}
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql
      - ./db/init:/docker-entrypoint-initdb.d:ro
    healthcheck:
      # Healthy = a password login over TCP to mandrii_test works, so both the
      # final server (not the init-time one) and the test database are there.
      test: ["CMD-SHELL", "PGPASSWORD=\"$$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U mandrii -d mandrii_test -tAc 'SELECT 1'"]
      interval: 2s
      timeout: 3s
      retries: 60
volumes:
  pgdata:
```

- **`name:`** fixes the project name, so the volume stays `mandrii-studio_pgdata` even if the folder is renamed.
- **The volume is mounted at `/var/lib/postgresql`**, where the 18 image declares it. A mount at `…/data` (the 17-and-older path) would leave the data in an anonymous volume that's lost when the container is recreated.
- **The port is published on loopback only.** A bare `5432:5432` listens on every interface, and Docker's port rules bypass the macOS and Linux firewalls.
- **The host port is fixed at 5432.** You have no local Postgres, so nothing will clash. A `POSTGRES_PORT` variable would be one more value to keep in step with both URLs. If a clash ever happens, the README says to change the port in both places.
- **`${POSTGRES_PASSWORD:?…}`** makes Compose refuse to start without a password, rather than run with an empty one. Compose reads it from `.env` next to `compose.yaml`.
- **The password appears in three variables** in `.env.example`: `POSTGRES_PASSWORD`, `DATABASE_URL` and `TEST_DATABASE_URL`, on adjacent lines with a comment to change all three together. Building the URLs from parts in code was rejected. `DATABASE_URL` is the one value a host gives you, so the API reads it as is everywhere. Any password works, but characters such as `@`, `:`, `/` or `#` must be percent-encoded in the two URLs. `.env.example` says so and suggests a letters-and-digits password to avoid it.
- **The health check runs a real login with `psql` over TCP to `mandrii_test`.** `pg_isready` can't prove a database exists (see Context), and the init-time server listens only on the socket. So a TCP login to `mandrii_test` succeeds only once the final server runs and the test database is there. A volume without `mandrii_test` never turns healthy, so `--wait` fails instead of the tests failing later. `$$` stops Compose from substituting the variable, so the shell inside the container reads its own `POSTGRES_PASSWORD`. `retries: 60` at a 2 s interval gives about 2 minutes before "unhealthy", which matches CI's `--wait-timeout 120`.
- **`db/init/01-test-db.sql`** holds `CREATE DATABASE mandrii_test;`. It runs as `POSTGRES_USER`, so `mandrii` owns it. It runs only on an empty volume, and the README says to `docker compose down -v` (which deletes local data) if `mandrii_test` is missing.
- **One role for both databases is fine locally.** It's a superuser, as the image always creates. Production gets an owner role for migrations and an app role limited to reading and writing rows, with the deploy change.
- **`.env.example`** (committed) lists `POSTGRES_PASSWORD`, `DATABASE_URL` and `TEST_DATABASE_URL`, with a placeholder password. `.gitignore` already ignores `.env` and keeps `.env.example`.

### 12. CI and Dependabot

- **In the `checks` job**, a step before `npm test` runs `docker compose up -d --wait --wait-timeout 120 postgres`. The job sets `POSTGRES_PASSWORD` to a fixed throwaway value and `TEST_DATABASE_URL` to match. It's not a secret: the container exists only for that run and listens on the runner's loopback. Using `compose.yaml` instead of a `services:` container means:
  - CI runs the same image tag and init script as development;
  - Dependabot updates one tag;
  - and service containers can't mount repo files, so the init script wouldn't run there.

  The image pull adds roughly 10 to 20 s per run.
- **`dependabot.yml`** gets a `docker-compose` entry: directory `/`, weekly, and a `compose-minor-patch` group with `update-types: [minor, patch]`, as the npm entry has. It ignores semver-major updates of `postgres`, since a major needs a data migration.

### 13. Docs

- `api/README.md`:
  - setup: `cp .env.example .env`, `docker compose up -d --wait`, `npm run migrate`, `npm run dev`;
  - `DATABASE_URL` in the configuration table;
  - adding a migration, with the never-edit rule;
  - connecting with `psql` (`docker compose exec postgres psql -U mandrii -d mandrii`) or a GUI (host `127.0.0.1`, port `5432`, user `mandrii`, password from `.env`);
  - resetting, and what `down -v` deletes;
  - a first line that no longer says posts live in memory.
- Root `README.md`: the Docker requirement.
- `openspec/config.yaml`: the "databases undecided" line says the API uses PostgreSQL.
- `docs/backlog.md`: production database roles, readiness endpoint, and retry columns for the notification job.

## Risks / Trade-offs

- **`npm test` now needs Docker running.** → `globalSetup` fails with one clear line saying how to start the database, instead of 165 connection errors.
- **Test files run one at a time (+2 s).** → Measured and acceptable. A per-worker database is the next step if the suite gets slow.
- **Hand-written table types can drift from the schema.** → Store and schema tests run against the migrated database. A drift that matters fails a test or the typecheck.
- **Tag and contact tables are designed before their APIs** (the owner's decision, so the whole schema is reviewed at once), and may need changes when those APIs arrive. Their five indexes serve no query yet. → While the tables are empty, a change is a cheap new migration, and an index on an empty table costs nothing.
- **The test database is dropped and rebuilt on every run.** → It only ever holds test data. The guard (decision 8) makes sure the URL can't point anywhere else.
- **The `18.7` tag is rebuilt in place for OS patches**, so it's not byte-for-byte reproducible. → Accepted; a digest pin costs weekly update noise (decision 1).
- **`docker compose down -v` deletes local data.** → The README says so next to the command.
- **A 5 s statement timeout could cancel a legitimate long API query.** → None exist. It's an option on `createDatabase` if one ever does. Migrations have no statement timeout (decision 5).
- **The init script runs only once.** If the volume was created before the script existed, `mandrii_test` is missing. → The health check fails, the README covers it, and `globalSetup` reports the missing database by name.
- **A future migration might be edited after it has been applied to the development database.** Nothing detects that. → The README states when a migration is frozen (decision 4), and every test run rebuilds from empty, so the edited version is what gets tested.

## Migration Plan

There is no existing data: posts lived in memory. Locally: `cp .env.example .env` and set a password, then `docker compose up -d --wait`, `npm run migrate`, `npm run dev`. CI needs no secrets. Rollback is reverting the change and `docker compose down -v`. Production comes with the deploy change: create the database and roles, set `DATABASE_URL`, and run `npm run migrate` as the release step.
