# Spec Delta

## ADDED Requirements

### Requirement: Contact details never reach the logs
No log line SHALL contain a contact message's name, email address or message text, or the Turnstile token. That covers the lines written for a rejected request, a failed notification and a failed database write.

#### Scenario: Rejected contact request
- **WHEN** a client sends `POST /contact` with name "Secret Name", email "secret@example.com" and a 5001-character message
- **THEN** the API responds 400 and no log line contains "Secret Name" or "secret@example.com"

#### Scenario: Failed notification
- **WHEN** a message from "secret@example.com" is stored and Resend answers 500 with a body that repeats the address
- **THEN** the warn line has the service and the outcome, and no log line contains "secret@example.com"

### Requirement: Outbound calls never log secrets or raw errors
Calls to Turnstile, Resend and Telegram SHALL log only the service, the outcome and, for Turnstile, Cloudflare's error codes. No log line SHALL contain a request URL, a header, a response body or a raw error from such a call, because the Telegram bot token is part of its URL and the Resend key is in a header.

#### Scenario: Network failure to Telegram
- **WHEN** the Telegram request fails at the network level
- **THEN** the warn line has service `telegram` and outcome `network`, and no log line contains the bot token or the request URL

#### Scenario: Resend rejects the key
- **WHEN** Resend answers 401
- **THEN** the warn line has service `email` and outcome `http-401`, and no log line contains the API key
