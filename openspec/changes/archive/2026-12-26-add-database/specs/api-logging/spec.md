# Spec Delta

## ADDED Requirements

### Requirement: Database error details never reach the logs
When a database error is logged, the log entry SHALL keep the error message, the Postgres error code and the constraint name, and SHALL NOT contain the detail Postgres adds about the rows involved, because it can hold stored values such as email addresses.

#### Scenario: Check violation during a request
- **WHEN** handling a request fails because the database rejects a row holding "ann@example.com"
- **THEN** the error-level log entry holds the error code and the constraint name
- **AND** no log entry contains "ann@example.com"

#### Scenario: Unique violation mapped to 409
- **WHEN** a client creates a post with a slug another post already uses
- **THEN** no log entry contains the database's detail text, such as `Key (slug)=`
