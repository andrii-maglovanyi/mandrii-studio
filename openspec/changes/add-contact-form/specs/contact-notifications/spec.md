# Spec Delta

## Purpose

Tells the owner about each new contact message by email and by Telegram, after the message is safely stored, and records which notifications went out.

## ADDED Requirements

### Requirement: Owner is notified after the message is stored
Once a message is committed, the API SHALL send an email to the owner and a Telegram message to the owner's chat, independently of each other and only after the visitor's response. A notification SHALL never be sent for a message that wasn't stored.

#### Scenario: Both notifications sent
- **WHEN** a valid message is stored and Resend and Telegram both accept their requests
- **THEN** one email and one Telegram message are sent for it
- **AND** the message's `emailed_at` and `telegram_sent_at` are set

#### Scenario: Storing fails
- **WHEN** storing a message fails
- **THEN** the API responds 500 with a problem+json body and no notification is sent

### Requirement: A failed notification never fails the form
When Resend or Telegram fails, answers with an error, or doesn't answer within 5 seconds, the visitor's response SHALL be unaffected, the failure SHALL be logged at warn level with the service and the status, and that notification's time SHALL stay empty. The other notification SHALL still be sent.

#### Scenario: Email fails
- **WHEN** a valid message is stored and Resend answers 500
- **THEN** the visitor still gets 202
- **AND** `emailed_at` stays empty, `telegram_sent_at` is set, and a warn line names the email notification

#### Scenario: Telegram hangs
- **WHEN** a valid message is stored and Telegram doesn't answer
- **THEN** the visitor gets 202 without waiting for Telegram
- **AND** `telegram_sent_at` stays empty after 5 seconds and `emailed_at` is set

### Requirement: Email content
The email SHALL be plain text, from the configured sender to the configured owner address, with the visitor's email as its reply-to address. Its subject SHALL name the visitor, with line breaks removed. Its body SHALL hold the name, email and message exactly as stored. Its idempotency key SHALL be derived from the message id, so the same message is never emailed twice.

#### Scenario: Email fields
- **WHEN** a message from "Ann" with email "ann@example.com" and message "Hello **there**" is stored
- **THEN** Resend receives a text email to the owner, with reply-to "ann@example.com", a subject naming "Ann", a body containing "Hello **there**" unchanged, and an idempotency key containing the message id

#### Scenario: Line break in the name
- **WHEN** a message's name contains a line break
- **THEN** the email subject has no line break

### Requirement: Telegram content
The Telegram message SHALL be plain text with no parse mode, holding the name, email and message. When that text would be longer than Telegram's limit of 4096 characters, the message part SHALL be cut and end with a note that the full text is in the email.

#### Scenario: Telegram fields
- **WHEN** a message "Hello **there**" is stored
- **THEN** Telegram receives a text with no parse mode containing the name, the email and "Hello **there**" unchanged

#### Scenario: Long message
- **WHEN** a 5000-character message is stored
- **THEN** the Telegram text is at most 4096 characters and ends with the note that the full text is in the email

### Requirement: Notifications can be turned off outside production
Outside production, a notification whose configuration is unset SHALL be skipped: nothing is sent, its time stays empty, and the API logs once at startup that it is off. In production, the configuration SHALL be required (see `api-lifecycle`).

#### Scenario: No Telegram configuration in development
- **WHEN** the API runs in development without `TELEGRAM_BOT_TOKEN` and a message is stored
- **THEN** the visitor gets 202, no Telegram request is made, and `telegram_sent_at` stays empty
