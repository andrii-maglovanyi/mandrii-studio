# Spec Delta

## ADDED Requirements

### Requirement: CI provides a test database
Before running the tests, the CI check SHALL start PostgreSQL from the repository's `compose.yaml`, the same definition developers use, and SHALL run the tests against its `mandrii_test` database. It SHALL use no repository secrets for this. If the database doesn't become healthy within 2 minutes, the CI check SHALL fail.

#### Scenario: Tests that need the database
- **WHEN** the CI check runs on a commit whose tests read and write the database
- **THEN** those tests run against a fresh `mandrii_test`, migrated from empty, and their result decides the check

#### Scenario: Database doesn't start
- **WHEN** the database container doesn't become healthy within 2 minutes
- **THEN** the CI check reports failure without running the tests
