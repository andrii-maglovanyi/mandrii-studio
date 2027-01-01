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

### Requirement: Contact services are configured and never shown
The API SHALL read `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `CONTACT_EMAIL_FROM`, `CONTACT_EMAIL_TO`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` with the other variables before startup. In production all six SHALL be required. Outside production, `TURNSTILE_SECRET_KEY` SHALL default to Cloudflare's always-pass test secret, and the others MAY be unset. No message, log line or error output SHALL contain the value of a key or token.

#### Scenario: Production without a key
- **WHEN** the API starts with `NODE_ENV=production` and no `RESEND_API_KEY`
- **THEN** it writes an error naming `RESEND_API_KEY` and exits with code 1 without listening

#### Scenario: Invalid address
- **WHEN** `CONTACT_EMAIL_TO` is set to "owner" (no `@`)
- **THEN** the API exits with code 1 naming `CONTACT_EMAIL_TO`

#### Scenario: Development without keys
- **WHEN** the API starts in development with none of the six variables
- **THEN** it starts, using the Turnstile test secret, with both notifications off

#### Scenario: Secrets never shown
- **WHEN** the configuration check fails for any reason while the secrets are set
- **THEN** no output contains the value of `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY` or `TELEGRAM_BOT_TOKEN`

### Requirement: Contact values are safe in URLs and headers
A contact variable's value with whitespace or a control character SHALL be invalid. The one exception is `CONTACT_EMAIL_FROM`, which MAY contain ASCII spaces in its `Name <address>` form, where the name and the address are checked; tabs, line breaks and other control characters SHALL be invalid there too. `TELEGRAM_BOT_TOKEN` SHALL have the form BotFather gives (digits, a colon, then letters, digits, `_` or `-`), because it is part of a request URL.

#### Scenario: Value with a line break
- **WHEN** `TELEGRAM_BOT_TOKEN` holds a line break or a space
- **THEN** the API exits with code 1 naming `TELEGRAM_BOT_TOKEN`, without its value

#### Scenario: Sender with a display name
- **WHEN** `CONTACT_EMAIL_FROM` is `Mandrii Studio <contact@mandrii.com>`
- **THEN** the API accepts it, and rejects the same value with a tab or a line break in it

#### Scenario: Bot token that would change the URL
- **WHEN** `TELEGRAM_BOT_TOKEN` is `123456:abc/def`
- **THEN** the API exits with code 1 naming `TELEGRAM_BOT_TOKEN`, without its value

### Requirement: Test secrets never protect production
In production, `TURNSTILE_SECRET_KEY` SHALL NOT be one of Cloudflare's published test secrets, which pass, fail or report a spent token for every request. Whenever a test secret is in use, the API SHALL log a warning at startup saying the contact form has no real human check.

#### Scenario: Test secret in production
- **WHEN** the API starts with `NODE_ENV=production` and `TURNSTILE_SECRET_KEY` set to `1x0000000000000000000000000000000AA`
- **THEN** it writes an error naming `TURNSTILE_SECRET_KEY` and exits with code 1 without listening

#### Scenario: Test secret in development
- **WHEN** the API starts in development with the default test secret
- **THEN** it starts and logs a warning that the contact form has no real human check

### Requirement: Shutdown waits for notifications in progress
On SIGTERM or SIGINT, the API SHALL let notifications that are already being sent finish or time out, and record their times, before it closes its database connections. This SHALL happen within the existing 10-second shutdown deadline. If the deadline passes first, the API SHALL exit with code 1 as for any request still running, and a notification whose time wasn't recorded SHALL stay unsent in the database.

#### Scenario: Notification in progress
- **WHEN** a message was just stored, its email is still being sent and answers after 1 second, and the process receives SIGTERM
- **THEN** `emailed_at` is recorded, no database-closed error is logged, and the process exits with code 0

#### Scenario: Notification outlives the deadline
- **WHEN** a notification is still waiting for its service when the shutdown deadline passes
- **THEN** the process logs that shutdown timed out and exits with code 1
- **AND** that notification's time stays empty

### Requirement: Sign-in settings are configured and checked
The API SHALL read `OWNER_EMAIL` and `STUDIO_URL` with the other variables before startup. In production both SHALL be required. Outside production they SHALL be set together or not at all, and when set they SHALL need `RESEND_API_KEY`, `CONTACT_EMAIL_FROM` and `CONTACT_EMAIL_TO` too (the contact email group, which is all or nothing). `OWNER_EMAIL` SHALL follow the contact form's email rule. No message SHALL quote `OWNER_EMAIL`'s value.

#### Scenario: Production without them
- **WHEN** the API starts with `NODE_ENV=production` and no `OWNER_EMAIL` or `STUDIO_URL`
- **THEN** it writes an error naming both and exits with code 1 without listening

#### Scenario: Half set
- **WHEN** the API starts in development with `OWNER_EMAIL` set and no `STUDIO_URL`
- **THEN** it exits with code 1 naming `STUDIO_URL`

#### Scenario: Without the email variables
- **WHEN** the API starts in development with both set and no `RESEND_API_KEY`
- **THEN** it exits with code 1 naming `RESEND_API_KEY`

#### Scenario: Not an address
- **WHEN** `OWNER_EMAIL` is `not-an-address-7f3`
- **THEN** the API exits with code 1 naming `OWNER_EMAIL`, and the output doesn't contain `not-an-address-7f3`

#### Scenario: Development without them
- **WHEN** the API starts in development with neither set
- **THEN** it starts, and sign-in by email answers 503

### Requirement: The studio address is an origin
`STUDIO_URL` SHALL be an absolute `https:` URL with no path other than `/`, no query, no fragment and no user name or password. Outside production `http:` SHALL also be accepted. Sign-in links SHALL be built from it alone, never from a request's `Host`.

#### Scenario: Wi-Fi address
- **WHEN** `STUDIO_URL` is `https://MacBook-Pro.local:3002`
- **THEN** the API starts, and links begin with `https://macbook-pro.local:3002/sign-in/link#`

#### Scenario: Path or plain HTTP in production
- **WHEN** `STUDIO_URL` is `https://studio.example/admin`, or `http://studio.example` with `NODE_ENV=production`
- **THEN** the API exits with code 1 naming `STUDIO_URL`

#### Scenario: Host header ignored
- **WHEN** `STUDIO_URL` is `https://studio.example` and a client requests a link with `Host: 127.0.0.1:3000`
- **THEN** the emailed link begins with `https://studio.example/sign-in/link#`, not with the request's host

### Requirement: The API answers only local host names
The running API SHALL answer a request only when its `Host` header (never a forwarded host), with any port removed and lower-cased, is exactly `127.0.0.1`, `localhost` or `[::1]`, in every mode. Any other `Host` SHALL get 421 with a problem+json body before any route runs, so a web page in the owner's browser can't reach the API by pointing its own domain at 127.0.0.1 (DNS rebinding). The deploy change adds its public names to this list.

#### Scenario: Local name
- **WHEN** the API runs in development and a client sends `GET /health` with `Host: 127.0.0.1:3000`
- **THEN** it answers 200

#### Scenario: Rebound name
- **WHEN** the API runs in development or production and a client connected to 127.0.0.1 sends `POST /auth/sign-in-links` with `Host: evil.example:3000`
- **THEN** it answers 421 with a problem+json body, and no email is sent

#### Scenario: No Host header
- **WHEN** a client sends a request with no `Host` header
- **THEN** the API answers 421

#### Scenario: Names that only contain a local name
- **WHEN** a client sends `Host: localhost.evil.example`, `127.0.0.1.evil.example`, `evil-localhost.example` or `[::ffff:127.0.0.1]`
- **THEN** the API answers 421
