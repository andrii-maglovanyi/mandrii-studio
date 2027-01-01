# Spec Delta

## ADDED Requirements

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
