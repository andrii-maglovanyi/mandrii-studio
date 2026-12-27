# Proposal

## Why

Every contact message gets a `delete_after` date 180 days after it arrives, but nothing deletes it, so names, emails and messages stay forever. Visitors also have nothing that tells them what happens to what they send. This is the smallest fix for a personal site: delete old messages automatically, document how to delete one person's messages on request, and write a short privacy note.

## What Changes

- The API deletes contact messages whose `delete_after` has passed: once when it starts, then once a day. A failed run is logged and the next one tries again; it never stops the API.
- The API README gets a one-line SQL command for deleting all messages from one email address, whatever its letter case, for when someone asks.
- A short privacy note for the contact form, `docs/privacy.md`, for the web page to show later: what is sent, who receives it, how long it's kept, and how to ask for deletion (hello@mandrii.com).

## Out of scope

- A delete-by-email command, endpoint or self-service page. One SQL line covers the rare request; a self-service page would need email verification.
- Changing what request logs hold. Logs keep the client IP address; how long the host keeps logs is decided with the deploy change, and the privacy note says only that logs are kept for a limited time.
- Deleting the copies in the owner's email inbox and Telegram chat. The owner does that by hand when asked.
- The notification retry job (backlog).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `contact-messages`: adds the requirement that messages past their deletion date are deleted automatically.

## Impact

- `api/src/contact/`: a delete query on the contact store and a small daily scheduler.
- `api/src/server-app.ts`: starts the scheduler when the app is ready and stops it before the database pool closes.
- `api/README.md`, `docs/privacy.md`, `docs/backlog.md`.
- No new dependency, no migration (the `delete_after` index already exists), no API change.
