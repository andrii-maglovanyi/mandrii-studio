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

### Requirement: Shutdown waits for notifications in progress
On SIGTERM or SIGINT, the API SHALL let notifications that are already being sent finish or time out before it closes its database connections and exits, within the 10-second shutdown deadline.

#### Scenario: Notification in progress
- **WHEN** a message was just stored, its email is still being sent, and the process receives SIGTERM
- **THEN** the email request finishes, `emailed_at` is recorded, and then the process exits with code 0
