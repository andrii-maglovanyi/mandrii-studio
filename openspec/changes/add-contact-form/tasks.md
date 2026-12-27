# Tasks

Every task ends with `npm test`, `npm run lint` and `npm run typecheck` passing, and is committed on its own. Each test starts red with an assertion failure (a stub returning wrong values first, never a missing module). A test that passes before its code exists is proved able to fail by breaking the code once.

## 1. Configuration

- [ ] 1.1 New variables in `api/src/config.ts` (design §6). Start with failing tests in `config.test.ts`: production without each of the six names it, development with none starts with the Turnstile test secret and both notifications off, a partial email or Telegram group names the missing variables, `CONTACT_EMAIL_TO` "owner" and a `CONTACT_EMAIL_FROM` without an address are rejected, `Name <a@b.co>` is accepted, and no error output contains a key or token value. Add the variables to `.env.example` with comments. Verify the tests pass.

## 2. The endpoint without spam protection

- [ ] 2.1 Install `@fastify/rate-limit` 11.3.1 in `api/` (approved), unused for now. Verify `npm ls @fastify/rate-limit -w api`, that the lockfile changes only for it and its four dependencies, `npm audit` reports 0 vulnerabilities, and the checks pass.
- [ ] 2.2 Fake services server in `api/src/testing/fake-services.ts` (design §8): siteverify, `/emails` and `sendMessage`, each settable to succeed, reject, answer 500 or hang, recording requests. Start with a failing test in `fake-services.test.ts` that a `fetch` to each route gets the answer the test set and is recorded. Verify it passes.
- [ ] 2.3 `POST /contact` stores a message and answers 202 (design §1, steps 2, 5, 6). Contact store in `api/src/contact/`, routes, TypeBox schemas, and `buildApp` options for the contact pieces. Start with failing tests: valid message is stored exactly (Markdown, line breaks, email case), missing fields and an unknown field give 400 naming them, each invalid field from the spec gives 400, NUL gives 400 naming `message`, the longest valid values pass, a database failure gives 500 problem+json. Verify the tests pass.

## 3. Spam protection

- [ ] 3.1 Honeypot. Start with failing tests: `website` filled gives 202 with nothing stored and no service called; `website` "" stores as usual. Verify they pass.
- [ ] 3.2 Turnstile (design §3). Start with failing tests against the fake server: a rejected token gives 400 naming `turnstileToken` and stores nothing; a 500 and a hanging siteverify each give 503 within about 6 s and store nothing; the request carries the secret, the token and the client address; an invalid body never reaches siteverify; with the real test secret default, a request in development passes. Verify they pass.
- [ ] 3.3 Rate limit (design §2). Start with failing tests: the sixth request from one address in the window gets 429 problem+json with `Retry-After` and is neither verified nor stored; another address is unaffected; `GET /posts` is not limited; after a short test window passes, the address can send again. Verify they pass.

## 4. Notifications

- [ ] 4.1 Background task tracker and `notify` (design §4). Start with failing tests: after a valid message both services are called and `emailed_at` and `telegram_sent_at` are set; the 202 arrives while both services hang; a hanging Telegram leaves `telegram_sent_at` empty after its 5 s timeout and `emailed_at` set; a Resend 500 leaves `emailed_at` empty, sets `telegram_sent_at` and logs one warn line naming the email notification and the status; no notification for a message whose insert failed. Verify they pass.
- [ ] 4.2 Email and Telegram content (design §5). Start with failing tests on the recorded requests: email to and from the configured addresses, reply-to the visitor, subject naming the visitor with line breaks removed and at most 150 characters, text body with the message unchanged, no `html`, idempotency key with the message id; Telegram with the chat id, no `parse_mode`, link previews off, message unchanged; a 5000-character message gives a Telegram text of at most 4096 characters ending with the note. Verify they pass.
- [ ] 4.3 Notifications off outside production. Start with failing tests: with no Telegram configuration no Telegram request is made and `telegram_sent_at` stays empty, the same for email, and one startup line says which notifications are off. Verify they pass.

## 5. Lifecycle and logging

- [ ] 5.1 Shutdown waits for notifications (design §4). Start with a failing test in `shutdown.test.ts`: a message is stored, its email is hanging for 1 s, SIGTERM arrives, the process exits 0 and `emailed_at` is set. Prove it can fail by removing the tracker's `onClose` hook, and check the hook order against the database's. Wire the real services and config in `server.ts`. Verify the test passes.
- [ ] 5.2 Contact details never reach the logs (design §7). Start with failing tests that send recognisable name, email, message and token values through a 400, a rejected token, a Turnstile outage, a failed email whose response body repeats the address, and a failed insert, and assert no log line contains any of them. Verify they pass.

## 6. Docs and final checks

- [ ] 6.1 Document `POST /contact` in `api/README.md`: fields, answers (202, 400, 429, 503), spam protection, the six variables and where to get each (Turnstile widget, Resend sending-only key and domain, BotFather and the chat id), the `trustProxy` note for the deploy, and a `curl` example that works in development with the test secret. Verify the example against `npm run dev` on the dev database, and delete only the message it created, by its id. Add backlog lines: the retry job for unsent notifications (Telegram may duplicate), `trustProxy` with the deploy change, and checking Turnstile's `hostname` with real keys.
- [ ] 6.2 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate --all --strict` from the repo root, with the output in the final report. Check broadly that nothing else builds the app without the new options, and that no secret or test key other than Cloudflare's published test secret appears in the repo (`git grep` for `re_`, `bot`, `TURNSTILE`).

## Workflow follow-up

- Request a code review, then archive the change so the spec updates merge with the code, then finish the branch.
