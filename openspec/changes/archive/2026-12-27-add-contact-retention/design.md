# Design

## Context

`contact_messages.delete_after` defaults to 180 days after `created_at`, and `contact_messages_delete_after_idx` exists for the delete (migration 0004). The API runs as one process on one cheap host, which isn't chosen yet. `createServerApp` already has one close hook that drains notifications and then destroys the pool. Every query runs with a 5-second statement timeout.

## Goals / Non-Goals

**Goals:** expired messages disappear without anyone remembering to do it; the scheduler adds no infrastructure and can't hurt request handling.

**Non-Goals:** sub-day precision; deleting in batches (the table holds a few messages a week); a lock against two instances (see Decisions).

## Decisions

### 1. The API runs the cleanup itself, not the host's cron

| Option | For | Against |
|---|---|---|
| **Timer inside the API** (chosen) | Works on any host with no setup; tested with the rest of the API; stops cleanly with it | Runs only while the API runs (fine: no API, no new messages) |
| Host cron or a scheduled container running a script | The usual Unix way; separate from the API | The host isn't picked; one more thing to set up, monitor and forget |
| `pg_cron` in Postgres | Runs in the database | An extension the official image doesn't include; managed hosts differ |

An in-process scheduler is the common choice for one small periodic job in a single-service app. It's worth moving to the host's scheduler only once there are several jobs or several instances.

### 2. One `DELETE … WHERE delete_after < now()`, no lock

The delete is idempotent: two instances running it at the same time both succeed, and each row is deleted once. So no advisory lock is needed even if a second instance ever appears. `now()` is the database's clock, so the API host's clock doesn't matter. The query uses the existing index and returns the number of rows deleted, which is logged.

### 3. A `setTimeout` chain every 24 hours, started on `onReady`

The first run happens when the app is ready (Fastify's `onReady`, just before it listens; server.ts has already checked the database), then each next run is scheduled 24 hours after the previous one finishes. A chain, unlike `setInterval`, can never start a run while the last one is still going. The timer is `unref`'d, so it never keeps a stopped process alive. On close, the scheduler clears its timer and waits for a run in progress. The close hook then runs in this order: stop the cleanup, drain notifications, destroy the pool.

A failed run (database down, statement timeout) is caught and logged at error level with the error code only, like other database errors (`logging.ts` redacts row detail). The next run is scheduled as usual. There's no retry before then: a day's delay changes nothing for retention.

The interval is a parameter so tests can use milliseconds; production uses 24 hours.

### 4. Delete-by-email is a documented SQL line, not code

```sql
DELETE FROM contact_messages WHERE lower(email) = lower('ann@example.com');
```

`lower(email)` matches the existing `contact_messages_email_lower_idx` and the spec's case-insensitive lookup. Requests will be rare, and the owner is the only one running it, so a command or endpoint would be code to maintain for nothing. The README shows how to run it with `psql` through Docker Compose locally; the production route comes with the deploy change.

### 5. The privacy note is plain text in `docs/`

There's no web app yet, so the note lives in `docs/privacy.md` and the contact page will show it later. It names the owner and hello@mandrii.com, says what the form sends and why (to read and reply), who else handles it (Cloudflare Turnstile for the spam check, Resend for email, Telegram), how long it's kept (180 days, then deleted automatically), that server logs record IP addresses for a limited time, and that people can ask for their messages to be deleted sooner, including the copies in email and Telegram. It covers what the ICO's [right to be informed](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/the-right-to-be-informed/) guidance asks for under UK GDPR (who, what, why, who receives it, how long, the visitor's rights), kept to a few sentences. It's information for visitors, not legal advice.

## Risks / Trade-offs

- [A message can live up to one day past `delete_after`] → Stated in the spec; the privacy note says "about six months".
- [The API is down for a long time, so nothing deletes] → The first run after it starts catches up, because the delete takes every expired row.
- [The run at startup adds a query to every start] → One indexed delete; negligible.
- [Copies in the inbox and Telegram outlive the database row] → The privacy note says so and offers deletion on request.
