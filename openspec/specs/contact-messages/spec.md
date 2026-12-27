# contact-messages Specification

## Purpose

Stores messages visitors send through the contact form, records whether the owner has been notified of each one, and deletes each message automatically once its deletion date has passed. The form endpoint is in `contact-form` and the notifications in `contact-notifications`.

## Requirements

### Requirement: Stored message rules
The database SHALL store each message with an `id`, `name`, `email`, `message` and `created_at` time. The name SHALL be 1 to 100 characters, not only whitespace. The email SHALL be at most 254 characters and stored exactly as the visitor typed it. The message SHALL be 1 to 5000 characters, not only whitespace.

#### Scenario: Valid message
- **WHEN** a message with name "Ann", email "Ann@Example.com" and message "Hello" is inserted
- **THEN** it is stored with email "Ann@Example.com", unchanged, and `created_at` set to the time of the insert

#### Scenario: Blank or missing fields
- **WHEN** a message with name "   ", with message "", or without an email is inserted
- **THEN** the database rejects it

#### Scenario: Too long
- **WHEN** a message with a 101-character name, a 255-character email or a 5001-character message is inserted
- **THEN** the database rejects it

### Requirement: Messages carry a deletion date
Each message SHALL have a `delete_after` time, which SHALL default to exactly 4320 hours (180 days of 24 hours) after `created_at` and MAY be set explicitly. It SHALL never be empty.

#### Scenario: Default deletion date
- **WHEN** a message is inserted without `delete_after`
- **THEN** its `delete_after` is exactly 4320 hours after its `created_at`, whatever the session time zone

#### Scenario: Empty deletion date
- **WHEN** a message is inserted with `delete_after` set to NULL
- **THEN** the database rejects it

### Requirement: Messages record owner notifications
Each message SHALL have an `emailed_at` and a `telegram_sent_at` time. An empty value SHALL mean that notification hasn't been sent yet. A new message SHALL have both empty.

#### Scenario: New message
- **WHEN** a message is inserted without notification times
- **THEN** its `emailed_at` and `telegram_sent_at` are both empty

#### Scenario: One notification sent
- **WHEN** `emailed_at` is set on a message and `telegram_sent_at` isn't
- **THEN** the message is among those still waiting for a notification, and stops being so once `telegram_sent_at` is set too

### Requirement: Messages are found by email regardless of case
A lookup of messages by email address SHALL match addresses that differ only in letter case, so a visitor asking to delete their data is found however they type their address.

#### Scenario: Different case
- **WHEN** messages from "Ann@Example.com" and "ann@example.com" exist and messages are looked up by "ANN@example.COM"
- **THEN** both messages are found

#### Scenario: Different address
- **WHEN** a message from "ann@example.com" exists and messages are looked up by "anna@example.com"
- **THEN** no message is found

### Requirement: Expired messages are deleted
The API SHALL delete every contact message whose `delete_after` time has passed, when it starts and then at least once every 24 hours while it runs, so no message outlives its `delete_after` by more than a day. Messages whose `delete_after` hasn't passed SHALL be kept, whether or not their notifications were sent.

#### Scenario: Expired message
- **WHEN** a message's `delete_after` is in the past and the API starts
- **THEN** the message is deleted

#### Scenario: Message not yet expired
- **WHEN** a message's `delete_after` is in the future, whether or not its notifications were sent
- **THEN** a run keeps it

#### Scenario: Daily run
- **WHEN** a message's `delete_after` passes while the API is running
- **THEN** the message is deleted within 24 hours, without a restart

### Requirement: Cleanup runs are logged and never stop the API
When a run deletes messages, the API SHALL log how many at info level, without any name, email or message text. When a run fails, the API SHALL log it at error level, keep serving requests, and try again at the next run. Shutdown SHALL wait for a run in progress before closing the database connections, and SHALL start no new run.

#### Scenario: Messages deleted
- **WHEN** a run deletes 2 messages
- **THEN** one info line says 2 messages were deleted, and holds no name, email or message text

#### Scenario: Database unavailable during a run
- **WHEN** a run can't reach the database
- **THEN** the API logs the failure at error level and keeps answering requests
- **AND** the next run deletes the expired messages once the database is back

#### Scenario: Shutdown during a run
- **WHEN** the API receives SIGTERM while a run is deleting messages
- **THEN** the run finishes before the database connections close, and no new run starts
