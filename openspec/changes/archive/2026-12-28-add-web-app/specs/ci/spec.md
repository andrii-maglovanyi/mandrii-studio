# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: CI provides a browser for page tests
Before running the tests, the CI check SHALL install the Chromium build that the repository's Playwright version expects, with its system libraries, and SHALL run the page tests in `npm test` against it. It SHALL install no other browser. If the install fails, the CI check SHALL fail. The CI check SHALL run with Next.js telemetry disabled.

#### Scenario: Page tests run
- **WHEN** the CI check runs on a commit with Playwright page tests in `web/`
- **THEN** they run in Chromium and their result decides the check

#### Scenario: Browser install fails
- **WHEN** installing Chromium fails
- **THEN** the CI check reports failure instead of skipping the page tests
