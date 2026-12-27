# Spec Delta

## ADDED Requirements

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
