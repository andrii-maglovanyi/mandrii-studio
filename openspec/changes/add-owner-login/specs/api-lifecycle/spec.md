# Spec Delta

## ADDED Requirements

### Requirement: Sign-in settings are configured and checked
The API SHALL read `OWNER_EMAIL` and `STUDIO_URL` with the other variables before startup. In production both SHALL be required. Outside production they SHALL be set together or not at all, and when set they SHALL need the email variables too. `OWNER_EMAIL` SHALL follow the contact form's email rule. No message SHALL quote `OWNER_EMAIL`'s value.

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
- **WHEN** `OWNER_EMAIL` is `owner`
- **THEN** the API exits with code 1 naming `OWNER_EMAIL`, and the output doesn't contain `owner`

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
- **WHEN** a client requests a link with `Host: evil.example`
- **THEN** the emailed link still begins with `STUDIO_URL`
