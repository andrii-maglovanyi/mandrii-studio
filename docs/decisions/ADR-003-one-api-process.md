# ADR-003: Run the API as one process, with its background work inside it

- Status: Accepted
- Date: 2026-12-27. Recorded after the fact: the decision was made piece by piece in add-contact-form and add-contact-retention, both merged on 2026-12-27. Their `design.md` files, at `openspec/changes/archive/2026-12-27-add-contact-form/design.md` (decisions 4 and 8) and `openspec/changes/archive/2026-12-27-add-contact-retention/design.md` (decision 1), have the full reasoning.

## Context

Until the contact form, the API only answered requests. The contact form brought work that happens outside a request, plus state that lives between requests:

- Once a message is stored, the owner is notified by email (Resend) and Telegram, without the visitor's 202 waiting for it.
- Expired contact messages are deleted once a day.
- `POST /contact` is rate limited per client address, which means counting requests over time.

Each of these needs somewhere to run or somewhere to keep its state. The constraints that shape the choice:

- Solo developer, one cheap production host, not chosen yet (`openspec/config.yaml`). Every extra moving part is something to set up, monitor and pay for.
- Low traffic: a few contact messages a week, one cleanup a day.
- A stored message must never be lost because a notification failed, and a slow notification service must not slow down visitors.
- A queue is undecided by project rule: one is picked only when a change needs it, by proposing options.

## Options considered

- **Inside the API process**: notifications run without the response waiting for them, a timer runs the cleanup, and the rate limiter counts in memory. Nothing to deploy beyond the API itself.
- **Outbox and a worker**: the request writes the message and an outbox row in one transaction, and a separate worker process sends the notifications with retries. Reliable delivery, but a second process to run, and a queue or polling loop to choose.
- **Host scheduler and shared state**: the cleanup runs from cron or a scheduled container, and the rate limiter keeps its counts in a shared store such as Redis. Works with many instances, but needs a host that offers both, plus another service to run.

## Decision

The API runs as one process on one host, and its background work runs inside that process. We chose this over a host scheduler and a shared store because, at this traffic, they would add infrastructure and change nothing a visitor or the owner would notice. An outbox worker would change one thing: it retries failed notifications automatically and durably, while today a notification can stay unsent indefinitely after a crash. At a few messages a week, every one of them stored, that reliability isn't yet worth a second process and a queue. We accept that background work stops when the process stops, that a notification can be lost until a retry job exists, and that rate-limit counts are lost on restart.

What this includes:

1. **Notifications run alongside the response, without a queue.** Once the message is committed, the handler starts the email and Telegram sends without awaiting them, then sends 202. The outbound calls may begin before the 202 is written, but the visitor never waits for them, and a visitor who disconnects can't stop them. Each send that the service confirms sets `emailed_at` or `telegram_sent_at`. A failed send is logged and leaves its column empty, and the message stays stored. The empty columns, found through `contact_messages_unsent_idx`, are the record of what a later retry job must send.
2. **Shutdown drains the background work before closing the pool.** One root `onClose` hook in `createServerApp` stops the cleanup, waits for pending notifications, then destroys the pool. One hook does all three in order, so no registration order can close the pool under a running notification. The 10 s shutdown deadline still applies: a notification still running at the deadline is cut off, and its column stays empty.
3. **The daily cleanup is a timer in the API.** It starts on `onReady` and runs one `DELETE … WHERE delete_after < now()`. Each next run starts 24 hours after the previous one started (or as soon as it ends, if it took longer), by a `setTimeout` chain, so two runs never overlap. The timer is `unref`'d. A failed run is logged and the next one runs as usual.
4. **The rate limiter keeps its counts in memory.** `@fastify/rate-limit` uses its default per-process store: 5 requests per 15 minutes per address on `POST /contact`. A restart resets the counts. Turnstile, not the rate limiter, is the main spam defence.

### Two processes at once

A deploy that starts the new version before stopping the old one runs two processes for a short time. That is allowed, and each part already copes with it:

- The cleanup delete is idempotent: if both processes run it, each row is still deleted once, so it needs no lock.
- Each process notifies only for messages it stored, and the old one drains its pending notifications on shutdown, so the overlap sends no duplicates.
- Each process counts the rate limit separately, so while both receive traffic an address can send up to twice the limit. Turnstile still checks every message.
- The old version runs against the new schema for that time, so an overlapping deploy is only safe when its migrations are backward-compatible (for example, adding a nullable column). A migration the old version can't run against uses ADR-002's stop, migrate, start window instead, with no overlap.

Two processes running permanently is a different setup. It needs this ADR revisited (below).

## Consequences

Easier:

- One process to deploy, monitor and restart. Any host that runs Node and reaches PostgreSQL will do.
- Background work is tested with the rest of the API, through `createServerApp` and the shutdown tests, with no extra services in CI.
- No queue, scheduler or Redis to choose, pay for or secure yet.

Harder:

- **A notification can be lost** if the process crashes, or the shutdown deadline passes, between the commit and the send. The message is stored and its column stays empty, but nothing resends it until the retry job exists (see the backlog). There's no reliable per-message warning either: a crash logs nothing about notifications, a missed shutdown deadline logs only `shutdown timed out`, and a failed send logs the service and outcome without the message id. Until the retry job exists, the way to find unsent messages is to query for rows whose `emailed_at` or `telegram_sent_at` is empty.
- **A retry can send a duplicate**, once there is one. Telegram has no idempotency key, and Resend's key, `contact-message/<id>/email`, only covers 24 hours.
- **Rate-limit counts reset on every restart or deploy**, and behind a proxy every visitor shares one count until `trustProxy` is set (the deploy change does that).
- **Cleanup only runs while the API runs.** After a long outage, the first run catches up, because it deletes every expired row.
- **Scaling out is not free.** More instances need a shared rate-limit store, and more jobs eventually need a scheduler that isn't the API.

## Revisit when

- The API needs a second permanent instance, or the host autoscales: move the rate limiter to a shared store, and check that every job is still safe to run twice.
- Lost notifications happen in practice, or the retry job starts to get complicated: consider an outbox and a worker. That brings in the project's first queue or worker process, which needs its own ADR.
- There are several periodic jobs, or one that is slow or heavy: move them to the host's scheduler or a worker, so they can't slow down request handling.
- The production host is chosen (the deploy change): confirm it runs the API as one long-lived process. A platform that scales to zero or freezes idle processes would stop the cleanup timer and could cut off notifications still running once the 202 is sent.
