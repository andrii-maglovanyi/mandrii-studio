# Spec Delta

## MODIFIED Requirements

### Requirement: CI provides a browser for page tests
Before running the tests, the CI check SHALL install the Chromium build that the repository's Playwright version expects, with its system libraries, and SHALL run the page tests in `npm test` against it. It SHALL install no other browser. If the install fails, the CI check SHALL fail. The CI check SHALL run with Next.js telemetry disabled.

#### Scenario: Page tests run
- **WHEN** the CI check runs on a commit with Playwright page tests in any workspace (`web/`, `studio/`)
- **THEN** they all run in Chromium and their results decide the check

#### Scenario: Browser install fails
- **WHEN** installing Chromium fails
- **THEN** the CI check reports failure instead of skipping the page tests
