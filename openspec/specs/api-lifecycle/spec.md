# api-lifecycle Specification

## Purpose

Defines how the API process starts and stops, so it never runs with broken configuration and a restart or deploy doesn't cut off requests that are already running.

## Requirements

### Requirement: Configuration is checked before startup
The API SHALL read and check all its environment variables before it listens or does any other startup work. If any variable is missing or invalid, the process SHALL write a message to standard error naming every bad variable and what it expects, and SHALL exit with code 1 without listening. An empty value SHALL count as unset. A value made only of spaces SHALL be invalid, `HOST` SHALL have no leading or trailing spaces, and `PORT` SHALL be plain decimal digits.

#### Scenario: Invalid port
- **WHEN** the API is started with `PORT=abc`
- **THEN** the process exits with code 1
- **AND** standard error names `PORT` and says it must be an integer from 0 to 65535
- **AND** standard error holds no stack trace
- **AND** nothing listens on any port

#### Scenario: Port that only looks like a number
- **WHEN** the API is started with `PORT` set to ` ` (a space), `1e3`, `0x50`, `3000.0` or `+80`
- **THEN** the process exits with code 1 and standard error names `PORT`

#### Scenario: Blank or padded host
- **WHEN** the API is started with `HOST` set to ` ` (a space) or ` 127.0.0.1`
- **THEN** the process exits with code 1 and standard error names `HOST`

#### Scenario: Several bad variables are reported together
- **WHEN** the API is started with `PORT=abc` and `NODE_ENV=prod`
- **THEN** the process exits with code 1
- **AND** standard error names both `PORT` and `NODE_ENV`

#### Scenario: Valid configuration
- **WHEN** the API is started with `PORT=0`, `DATABASE_URL` naming a running database, and no other variables
- **THEN** it listens and `GET /health` responds 200

### Requirement: The mode is set by NODE_ENV
`NODE_ENV` SHALL accept `development`, `production` or `test`, and SHALL default to `development` when unset. In development and test, `PORT` SHALL default to 3000 and `HOST` to `127.0.0.1`. In production, `PORT` and `HOST` SHALL have no defaults.

#### Scenario: Unknown mode
- **WHEN** the API is started with `NODE_ENV=staging`
- **THEN** the process exits with code 1 and standard error names `NODE_ENV` and the allowed values

#### Scenario: Production without a port
- **WHEN** the API is started with `NODE_ENV=production`, `HOST=127.0.0.1` and no `PORT`
- **THEN** the process exits with code 1 and standard error says `PORT` is required in production

#### Scenario: Development defaults
- **WHEN** the API is started with only `DATABASE_URL` set
- **THEN** it listens on `127.0.0.1:3000`

### Requirement: A failed listen stops the process
If the API cannot listen on the configured host and port, the process SHALL log the reason and exit with code 1.

#### Scenario: Port already in use
- **WHEN** the API is started on a port another process already listens on
- **THEN** the process exits with code 1
- **AND** the log says the address is already in use

### Requirement: Graceful shutdown on a signal
On SIGTERM or SIGINT the API SHALL stop accepting new connections, let requests already being handled finish with their normal responses, close its database connections, and then exit with code 0. A request that arrives on an already open connection after the signal SHALL get a 503 problem+json response and the connection SHALL be closed.

#### Scenario: Request in flight finishes
- **WHEN** a request is being handled and the process receives SIGTERM
- **THEN** that request completes with its normal response
- **AND** the process then exits with code 0

#### Scenario: New connection is refused
- **WHEN** the process has received SIGTERM and is waiting for a request in flight
- **THEN** a new connection to its port is refused

#### Scenario: New request on an open connection
- **WHEN** the process has received SIGTERM and a new request arrives on a keep-alive connection that was already open
- **THEN** the API responds 503 with a problem+json body and `Connection: close`

#### Scenario: Idle server
- **WHEN** no request is in flight and the process receives SIGTERM
- **THEN** the process exits with code 0

#### Scenario: Database connections are closed
- **WHEN** the process receives SIGTERM
- **THEN** its database connections are closed after the last request finishes and before the process exits

### Requirement: Shutdown has a deadline
If requests in flight have not finished 10 seconds after the first signal, the API SHALL log that shutdown timed out and exit with code 1. A second SIGTERM or SIGINT during shutdown SHALL make the process exit with code 1 at once.

#### Scenario: Request outlives the deadline
- **WHEN** the process receives SIGTERM while a request is still being handled 10 seconds later
- **THEN** the process logs that shutdown timed out and exits with code 1

#### Scenario: Second signal
- **WHEN** the process receives SIGINT while it is already shutting down
- **THEN** the process exits with code 1 at once

### Requirement: The database URL is required and never shown
`DATABASE_URL` SHALL be required in every mode and SHALL be a `postgres://` or `postgresql://` URL. It SHALL be checked with the other variables before startup. No message, log line or error output SHALL contain its value, because it holds the database password.

#### Scenario: Missing database URL
- **WHEN** the API is started without `DATABASE_URL`, in any mode
- **THEN** the process exits with code 1 and standard error says `DATABASE_URL` is required

#### Scenario: Not a Postgres URL
- **WHEN** the API is started with `DATABASE_URL=mysql://mandrii:s3cret@127.0.0.1/mandrii`
- **THEN** the process exits with code 1 and standard error names `DATABASE_URL`
- **AND** standard error doesn't contain `s3cret`

### Requirement: The database is reachable before listening
After the configuration check and before listening, the API SHALL connect to the database. If it can't within 5 seconds, or the database refuses the login, the process SHALL log that the database is unreachable and why, without the password, and exit with code 1 without listening.

#### Scenario: Database reachable
- **WHEN** the API is started with `DATABASE_URL` naming a running database
- **THEN** it listens and `GET /health` responds 200

#### Scenario: Nothing answers
- **WHEN** the API is started with `DATABASE_URL` naming a port nothing listens on
- **THEN** the process exits with code 1 within 10 seconds
- **AND** the log says the database is unreachable
- **AND** nothing listens on the API's port

#### Scenario: Wrong password
- **WHEN** the API is started with `DATABASE_URL` holding the wrong password `wrong-s3cret`
- **THEN** the process exits with code 1
- **AND** neither the log nor standard error contains `wrong-s3cret`
