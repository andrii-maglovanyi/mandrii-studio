# contact-notifications Specification

## Purpose

Tells the owner about each new contact message by email and by Telegram, after the message is safely stored, and records which notifications went out.

## Requirements

### Requirement: Owner is notified after the message is stored
Once a message is committed, the API SHALL send an email to the owner and a Telegram message to the owner's chat, independently of each other and without delaying the visitor's response. A notification SHALL never be sent for a message that wasn't stored.

#### Scenario: Both notifications sent
- **WHEN** a valid message is stored and Resend and Telegram both accept their requests
- **THEN** one email and one Telegram message are sent for it
- **AND** the message's `emailed_at` and `telegram_sent_at` are set

#### Scenario: Storing fails
- **WHEN** storing a message fails
- **THEN** the API responds 500 with a problem+json body and no notification is sent

### Requirement: What counts as sent
A notification's time SHALL be recorded only when its service confirms the send. For Resend, that means a 2xx answer whose JSON holds a non-empty string `id`. For Telegram, it means a 2xx answer whose JSON holds `ok: true`. Any other answer SHALL count as a failure.

#### Scenario: Resend answers without an id
- **WHEN** Resend answers 200 with `{}` or with a body that isn't JSON
- **THEN** `emailed_at` stays empty and the failure is logged

#### Scenario: Telegram declines
- **WHEN** Telegram answers 200 with `{"ok": false}`, or 200 with a body that isn't JSON
- **THEN** `telegram_sent_at` stays empty and the failure is logged

### Requirement: A failed notification never fails the form
When Resend or Telegram fails, the visitor's response SHALL be unaffected and that notification's time SHALL stay empty. A failure here means an error answer, no answer within the timeout (5 seconds), or an answer that doesn't confirm the send. The failure SHALL be logged at warn level with only the service (`email` or `telegram`) and an outcome: `timeout`, `network`, `invalid-response` or `http-<status>`. The other notification SHALL still be sent.

#### Scenario: Email fails
- **WHEN** a valid message is stored and Resend answers 500
- **THEN** the visitor still gets 202
- **AND** `emailed_at` stays empty, `telegram_sent_at` is set, and a warn line has service `email` and outcome `http-500`

#### Scenario: Telegram hangs
- **WHEN** a valid message is stored and Telegram doesn't answer
- **THEN** the visitor gets 202 without waiting for Telegram
- **AND** after the timeout `telegram_sent_at` stays empty, `emailed_at` is set, and a warn line has service `telegram` and outcome `timeout`

### Requirement: Email content
The email SHALL be plain text, from the configured sender to the configured owner address, with the visitor's email as its only reply-to address. Its subject SHALL name the visitor, with line breaks and control characters removed. Its body SHALL hold the name, email and message exactly as stored. Its idempotency key SHALL be derived from the message id, so a retry within Resend's 24-hour idempotency window doesn't send it again. A retry after that window MAY send a second email.

#### Scenario: Email fields
- **WHEN** a message from "Ann" with email "ann@example.com" and message "Hello **there**" is stored
- **THEN** Resend receives a text email to the owner, with reply-to "ann@example.com", a subject naming "Ann", a body containing "Hello **there**" unchanged, and an idempotency key containing the message id

#### Scenario: Line break in the name
- **WHEN** a message's name contains a line break
- **THEN** the email subject has no line break

### Requirement: Telegram content
The Telegram message SHALL be plain text with no parse mode and no link preview, holding the name, email and message. When that text would be longer than Telegram's limit of 4096 characters, the message part SHALL be cut on a whole character, never inside one, and end with a note that the full text is in the email.

#### Scenario: Telegram fields
- **WHEN** a message "Hello **there**" is stored
- **THEN** Telegram receives a text with no parse mode, link previews off, containing the name, the email and "Hello **there**" unchanged

#### Scenario: Long message
- **WHEN** a 5000-character message is stored
- **THEN** the Telegram text is at most 4096 characters and ends with the note that the full text is in the email

#### Scenario: Cut next to an emoji
- **WHEN** a long message has an emoji exactly where the cut falls
- **THEN** the Telegram text holds no half of the emoji: it is either whole or left out

### Requirement: Notifications can be turned off outside production
Outside production, a notification whose configuration is unset SHALL be skipped: nothing is sent, its time stays empty, and the API logs once at startup that it is off. In production, the configuration SHALL be required (see `api-lifecycle`).

#### Scenario: No Telegram configuration in development
- **WHEN** the API runs in development without `TELEGRAM_BOT_TOKEN` and a message is stored
- **THEN** the visitor gets 202, no Telegram request is made, and `telegram_sent_at` stays empty
