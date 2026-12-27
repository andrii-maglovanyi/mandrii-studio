# Tasks

Every task ends with `npm test`, `npm run lint` and `npm run typecheck` passing, and is committed on its own. Each test starts red with an assertion failure (a stub returning wrong values first, never a missing module). A test that passes before its code exists is proved able to fail by breaking the code once.

## 1. Configuration

- [x] 1.1 New variables in `api/src/config.ts` (design §6). Start with failing tests in `config.test.ts`:
  - production without each of the six names it;
  - production with each of Cloudflare's three test secrets names `TURNSTILE_SECRET_KEY`;
  - development with none starts with the always-pass secret and both notifications off;
  - a partial email or Telegram group names the missing variables;
  - a value with a space, a tab or a line break names its variable;
  - `CONTACT_EMAIL_TO` "owner" and a `CONTACT_EMAIL_FROM` without an address are rejected, and `Name <a@b.co>` is accepted;
  - no error output contains a key or token value.

  Add the variables to `.env.example` with comments. Verify the tests pass.

## 2. The endpoint without spam protection

- [x] 2.1 Install `@fastify/rate-limit` 11.3.1 in `api/` (approved), unused for now. Verify:
  - `npm ls @fastify/rate-limit -w api` shows it;
  - the lockfile changes only for it and those of its dependencies (`@lukeed/ms`, `ip-address`, `toad-cache`, `fastify-plugin`) not already there;
  - `npm audit` reports 0 vulnerabilities;
  - the checks pass.
- [x] 2.2 Fake services server in `api/src/testing/fake-services.ts` (design §9): siteverify, `/emails` and `sendMessage`, each settable to a success, a rejection, any status, a non-JSON body or hanging, recording requests, and destroying its sockets on close. Start with failing tests in `fake-services.test.ts`: a `fetch` to each route gets the answer the test set and is recorded, and `close()` returns promptly while a request is hanging. Verify they pass.
- [x] 2.3 Email rule (design §2) as a pure function or schema with its own tests. Start with failing tests for every accepted and rejected address in the spec, plus 254 and 255 characters. Verify they pass.
- [x] 2.4 `POST /contact` stores a message and answers 202 (design §1, steps 2, 5, 6). Add the contact store in `api/src/contact/`, the routes, the TypeBox schemas, and the `buildApp` options for the contact pieces. Start with failing tests:
  - a valid message is stored exactly (Markdown, line breaks, email case);
  - missing fields and an unknown field give 400 naming them;
  - each invalid field from the spec gives 400;
  - NUL gives 400 naming `message`;
  - the longest valid values pass;
  - a database failure gives 500 problem+json.

  Verify the tests pass.

## 3. Spam protection

- [x] 3.1 Honeypot `referenceCode` (design §2). Start with failing tests:
  - filled gives 202 with nothing stored and no service called;
  - "" stores as usual;
  - a number or 201 characters gives 400 naming `referenceCode`.

  Verify they pass.
- [x] 3.2 Turnstile client and check (design §3), with an injected short timeout. Start with failing tests against the fake server:
  - each token error code gives 400 naming `turnstileToken`;
  - each secret, request or internal error code gives 503 and one error-level line with the codes;
  - a 500, a hang, a non-JSON 200 and a 200 without a boolean `success` each give 503;
  - nothing is stored in any of these cases;
  - the request carries the secret, the token and the client address;
  - an invalid body never reaches siteverify;
  - with the development default, the published always-pass secret is what the fake receives.

  Verify they pass.
- [x] 3.3 Rate limit (design §8). Start with failing tests:
  - the sixth request from one address in the window gets 429 problem+json with `Retry-After` and is neither verified nor stored;
  - another address is unaffected;
  - `GET /posts` is not limited;
  - after a short test window ends, the address can send again.

  Verify they pass.

## 4. Notifications

- [x] 4.1 `notify`, the pending set and `drainNotifications()` (design §4), with injected short timeouts. Start with failing tests:
  - after a valid message both services are called and both times are set;
  - the 202 arrives while both services hang;
  - a hanging Telegram leaves `telegram_sent_at` empty with outcome `timeout` and sets `emailed_at`;
  - a Resend 500 leaves `emailed_at` empty, sets `telegram_sent_at`, and logs one warn line with service `email` and outcome `http-500`;
  - no notification is sent for a message whose insert failed.

  Verify they pass.
- [x] 4.2 What counts as sent (design §4 step 2). Start with failing tests:
  - Resend 200 with `{}` and with non-JSON leave `emailed_at` empty (`invalid-response`);
  - Telegram 200 with `{"ok": false}` and with non-JSON leave `telegram_sent_at` empty;
  - a network failure gives outcome `network`.

  Verify they pass.
- [ ] 4.3 Email and Telegram content (design §5). Start with failing tests on the recorded requests:
  - the email goes to and from the configured addresses, with `reply_to` the one-element visitor array;
  - its subject names the visitor, with line breaks removed and at most 150 characters;
  - its text body holds the message unchanged, there is no `html`, and the idempotency key holds the message id;
  - Telegram gets the chat id, no `parse_mode`, link previews off and the message unchanged;
  - a 5000-character message gives a Telegram text of at most 4096 characters ending with the note;
  - an emoji at the cut is never split.

  Verify they pass.
- [ ] 4.4 Notifications off outside production. Start with failing tests:
  - with no Telegram configuration, no Telegram request is made and `telegram_sent_at` stays empty;
  - the same holds for email;
  - one startup line says which notifications are off;
  - one startup warning appears when a test Turnstile secret is in use.

  Verify they pass.

## 5. Lifecycle and logging

- [ ] 5.1 Drain before the pool closes (design §4). `closeDatabaseOnClose` takes the drain as a `before` step, and `server.ts` wires the real services, config and that single hook. Start with failing tests in `shutdown.test.ts`:
  - a message is stored, its email answers after 1 s, and SIGTERM arrives: `emailed_at` is set, no closed-pool error is logged, and the exit code is 0;
  - with a short shutdown deadline and an email that never answers, the exit code is 1 and `emailed_at` stays empty.

  Prove the first can fail by destroying the pool before the drain. Verify both pass.
- [ ] 5.2 No contact details or secrets in logs (design §7). Start with failing tests that send recognisable name, email, message, token, API key and bot token values through:
  - a 400;
  - a rejected token;
  - a Turnstile outage and a wrong-secret answer;
  - a failed email whose response body repeats the address;
  - a Resend 401;
  - a Telegram network failure;
  - a failed insert.

  Assert no log line contains any of them. Verify they pass.

## 6. Docs and final checks

- [ ] 6.1 Document `POST /contact` in `api/README.md`:
  - the fields, including the hidden `referenceCode`;
  - the answers (202, 400, 429, 503);
  - the spam protection;
  - the six variables and where to get each: the Turnstile widget, a Resend sending-only key and verified domain, and BotFather and your chat id;
  - that production must set `NODE_ENV=production` and `trustProxy` before the form is exposed;
  - a `curl` example that works in development with the test secret.

  Verify the example against `npm run dev` on the dev database, then delete only the message it created, by its id. Add backlog lines:
  - the retry job for unsent notifications (Telegram may duplicate, and email may after 24 hours);
  - `trustProxy` and an explicit `NODE_ENV=production` with the deploy change;
  - checking Turnstile's `hostname` with real keys;
  - international email addresses.
- [ ] 6.2 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate --all --strict` from the repo root, with the output in the final report. Also check:
  - nothing else builds the app without the new options;
  - `git grep` for the six variable names finds them only in config, tests, `.env.example` and docs, with no values other than Cloudflare's published test secrets;
  - `git grep -E 're_[A-Za-z0-9_]{20,}|[0-9]{8,10}:[A-Za-z0-9_-]{35}'` (Resend key and Telegram token shapes) finds nothing. The backlog's secret-scanning item stays the full answer.

## Workflow follow-up

- Request a code review, then archive the change so the spec updates merge with the code, then finish the branch.
