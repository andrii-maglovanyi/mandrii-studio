# Spec Delta

## ADDED Requirements

### Requirement: Contact details never reach the logs
No log line SHALL contain a contact message's name, email address or message text, or the Turnstile token, including the lines written for a rejected request, a failed notification or a failed database write.

#### Scenario: Rejected contact request
- **WHEN** a client sends `POST /contact` with name "Secret Name", email "secret@example.com" and a 5001-character message
- **THEN** the API responds 400 and no log line contains "Secret Name" or "secret@example.com"

#### Scenario: Failed notification
- **WHEN** a message from "secret@example.com" is stored and Resend answers 500 with a body that repeats the address
- **THEN** the warn line names the email notification and the status, and no log line contains "secret@example.com"
