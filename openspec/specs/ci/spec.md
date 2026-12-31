# ci Specification

## Purpose

Runs the project's checks automatically on every pull request and on `main`, and stops a change from merging into `main` until those checks pass.

## Requirements

### Requirement: Checks run on pull requests and on main
The CI check SHALL run on every pull request that targets `main`, including each new push to it, and on every push to `main`. It SHALL run the same commands a developer runs locally from the repo root: a clean install from the lockfile, `npm run lint`, `npm run typecheck` and `npm test`.

#### Scenario: Pull request opened
- **WHEN** a pull request targeting `main` is opened or receives a new commit
- **THEN** the CI check runs lint, typecheck and tests on that commit and reports its result on the pull request

#### Scenario: Push to main
- **WHEN** a commit lands on `main`
- **THEN** the CI check runs on that commit and its result is shown on the commit

#### Scenario: New workspace added
- **WHEN** a new npm workspace with its own `test` and `typecheck` scripts is added to the root `package.json`, and its tests need nothing beyond what the CI check already provides (Node, the test database and Chromium)
- **THEN** the CI check runs its tests, type checks and lint without any change to the workflow

### Requirement: Any failing step fails the check
The CI check SHALL report failure when any step fails, and SHALL NOT continue to report success when a later step was skipped because an earlier one failed.

#### Scenario: All steps pass
- **WHEN** install, lint, typecheck and tests all exit 0
- **THEN** the CI check reports success

#### Scenario: Lint error
- **WHEN** a commit contains a lint error
- **THEN** the CI check reports failure

#### Scenario: Type error
- **WHEN** a commit contains a TypeScript type error
- **THEN** the CI check reports failure

#### Scenario: Failing test
- **WHEN** a commit makes any test fail
- **THEN** the CI check reports failure

#### Scenario: Lockfile out of sync
- **WHEN** `package.json` and `package-lock.json` disagree
- **THEN** the install step fails and the CI check reports failure, instead of resolving new versions

### Requirement: Node version comes from the repo
The CI check SHALL use the Node version named in `.nvmrc`, so CI and local development run the same major version.

#### Scenario: Version file present
- **WHEN** `.nvmrc` names Node 26
- **THEN** the CI check runs on Node 26

#### Scenario: Version file missing
- **WHEN** `.nvmrc` is missing or names no valid version
- **THEN** the CI check reports failure instead of running on a default Node version

### Requirement: CI runs with read-only access
The CI check SHALL run with read-only access to repository contents, SHALL NOT receive repository secrets, and SHALL NOT leave a write-capable token in the checked-out working tree.

#### Scenario: Normal run
- **WHEN** the CI check runs
- **THEN** its token can read the repository's contents and nothing else

#### Scenario: Step tries to write
- **WHEN** a step in the CI check tries to push to the repository
- **THEN** GitHub refuses the write

### Requirement: Merging into main needs green checks
A pull request SHALL NOT be mergeable into `main` until the CI check and the dependency review check have passed on its latest commit. The gate SHALL apply to the repository owner as well, with no bypass.

#### Scenario: Checks pass
- **WHEN** both required checks pass on the pull request's latest commit
- **THEN** the pull request can be merged (if the ruleset's other rules are met)

#### Scenario: A check fails
- **WHEN** either required check fails on the pull request's latest commit
- **THEN** GitHub blocks the merge, for the owner too

#### Scenario: Checks still running
- **WHEN** a new commit is pushed and its checks have not finished
- **THEN** GitHub blocks the merge until they pass

### Requirement: Superseded pull request runs are cancelled
When a pull request receives a new commit while its CI check is still running, the older run SHALL be cancelled. Runs on `main` SHALL NOT be cancelled by later pushes.

#### Scenario: Two quick pushes to a pull request
- **WHEN** a second commit is pushed to a pull request while the first commit's CI check is running
- **THEN** the first run is cancelled and only the second commit's result gates the merge

#### Scenario: Two quick merges to main
- **WHEN** two commits land on `main` in quick succession
- **THEN** both commits get a complete CI run

### Requirement: Runs have a time limit
Each CI job SHALL fail if it runs longer than 10 minutes.

#### Scenario: Hung step
- **WHEN** a step hangs (for example a test that never finishes)
- **THEN** the job is stopped after 10 minutes and the CI check reports failure

### Requirement: CI provides a test database
Before running the tests, the CI check SHALL start PostgreSQL from the repository's `compose.yaml`, the same definition developers use, and SHALL run the tests against its `mandrii_test` database. It SHALL use no repository secrets for this. If the database doesn't become healthy within 2 minutes, the CI check SHALL fail.

#### Scenario: Tests that need the database
- **WHEN** the CI check runs on a commit whose tests read and write the database
- **THEN** those tests run against a fresh `mandrii_test`, migrated from empty, and their result decides the check

#### Scenario: Database doesn't start
- **WHEN** the database container doesn't become healthy within 2 minutes
- **THEN** the CI check reports failure without running the tests

### Requirement: CI provides a browser for page tests
Before running the tests, the CI check SHALL install the Chromium build that the repository's Playwright version expects, with its system libraries, and SHALL run the page tests in `npm test` against it. It SHALL install no other browser. If the install fails, the CI check SHALL fail. The CI check SHALL run with Next.js telemetry disabled.

#### Scenario: Page tests run
- **WHEN** the CI check runs on a commit with Playwright page tests in any workspace (`web/`, `studio/`)
- **THEN** they all run in Chromium and their results decide the check

#### Scenario: Browser install fails
- **WHEN** installing Chromium fails
- **THEN** the CI check reports failure instead of skipping the page tests

### Requirement: Workspace suites run at the same time
`npm test` at the repo root SHALL start the `test` script of every workspace that has one at the same time, and SHALL skip workspaces without one. It SHALL print each suite's output as one block when that suite ends, then a summary with each suite's result and time. It SHALL exit 0 only when every suite passed, and only after every suite has ended. When interrupted, it SHALL stop every process its suites started.

#### Scenario: All suites pass
- **WHEN** every workspace's `test` script exits 0
- **THEN** `npm test` prints each suite's output and a summary listing every suite as passed, and exits 0

#### Scenario: One suite fails
- **WHEN** one workspace's `test` script exits non-zero while the others pass
- **THEN** the other suites still run to their end, the summary names the failed suite, its full output is printed, and `npm test` exits non-zero

#### Scenario: Outputs don't interleave
- **WHEN** two suites print at the same time
- **THEN** each suite's lines appear together in its own block, headed with its workspace name

#### Scenario: Workspace without tests
- **WHEN** a workspace has no `test` script
- **THEN** `npm test` doesn't run anything for it and still passes if the others pass

#### Scenario: Workspaces can't be listed
- **WHEN** `npm test` can't list the workspaces (the listing command fails or its output can't be read)
- **THEN** it prints the error, starts no suite, and exits non-zero

#### Scenario: No workspace has tests
- **WHEN** the workspaces are listed but none has a `test` script
- **THEN** `npm test` prints that no tests were found, starts nothing, and exits non-zero instead of passing with no tests run

#### Scenario: Run interrupted
- **WHEN** `npm test` is stopped with Ctrl+C or SIGTERM while suites and their test servers are running
- **THEN** every suite and every process it started stops, no test server is left listening on its port, and `npm test` exits non-zero

#### Scenario: A suite can't start
- **WHEN** a workspace's `test` script fails to start (for example, its command doesn't exist)
- **THEN** that suite counts as failed, its error is printed in its block, and `npm test` exits non-zero
