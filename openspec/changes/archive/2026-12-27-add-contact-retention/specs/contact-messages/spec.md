## ADDED Requirements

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
