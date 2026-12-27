# Tasks

## 1. Delete expired messages

- [x] 1.1 Add `deleteExpired()` to the contact store, resolving with the number of rows deleted. Starts with a failing test against the test database: messages with `delete_after` one minute in the past are deleted, one minute in the future are kept, an expired message with unsent notifications is deleted too, and the count is returned.

## 2. Daily scheduler

- [x] 2.1 Add the cleanup scheduler (design §3) with an injectable interval. Starts with failing tests using a fake store and a short interval: it runs once on start and again after each interval; a run that deleted rows logs one info line with the count and no message fields; a run that deleted nothing logs nothing.
- [x] 2.2 A failed run logs at error level and the next run still happens. Starts with a failing test whose fake store throws on the first call and succeeds on the second.
- [x] 2.3 Stopping clears the timer and waits for a run in progress; no run starts after stop. Starts with a failing test whose fake store's delete is held open while stop is called.

## 3. Wire it into the server app

- [x] 3.1 Start the scheduler on `onReady` in `createServerApp` and stop it first in the close hook, before notifications drain and the pool closes. Starts with a failing test: an expired message inserted before `app.ready()` is gone after it, and `app.close()` completes without a query on a destroyed pool.

## 4. Documentation

- [x] 4.1 `api/README.md`: describe the automatic deletion, and add the delete-by-email SQL with the `docker compose exec` command to run it locally. Verify by running the documented command against the dev database on a message created for the check, deleting only that row.
- [x] 4.2 Write `docs/privacy.md` (design §5). Verify each statement against the code and config: what's stored, the services called, the 180 days, the log contents.
- [x] 4.3 `docs/backlog.md`: update the privacy item, since log contents stay as they are and only the log retention is left for the deploy change. Verify by reading the file.

## 5. Checks

- [ ] 5.1 Run `npm run lint`, `npm run typecheck`, `npm test`, `npm audit` and `openspec validate --all --strict` under Node 26; all pass.

## Workflow follow-up

- Code review (`requesting-code-review`), then archive. At archive, the `contact-messages` Purpose ("Nothing deletes messages yet") needs updating; ask before editing it.
- `finishing-a-development-branch`.
