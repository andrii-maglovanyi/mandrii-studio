# api

HTTP API for mandrii.com (Fastify, TypeScript). Posts are stored in PostgreSQL (see [Database](#database)); the API needs it running to start.

Every `/studio/*` route needs the owner's session (sign-in by email link, below). It listens on `127.0.0.1` and answers only `127.0.0.1`, `localhost` and `[::1]` in `Host`; it isn't ready for a network until the deploy change sets its public names, `trustProxy` and per-visitor sign-in limits.

## Run

Use the project's Node version first (`nvm use` in the repo root, Node 26).

```sh
npm run dev -w api     # restarts on file changes
npm start -w api       # no watching
```

It listens on `http://127.0.0.1:3000`. Set `PORT` and `HOST` to change that.

```sh
curl -i http://127.0.0.1:3000/health
```

## Configuration

Set through environment variables. Empty counts as unset. They're all checked before the server starts. If any is missing or invalid, the process prints each problem to stderr and exits with code 1.

| Variable | Allowed values | Default in development and test | Default in production |
|---|---|---|---|
| `NODE_ENV` | `development`, `production`, `test` | `development` | (set it to `production`) |
| `PORT` | integer 0–65535 | `3000` | none, required |
| `HOST` | address to listen on | `127.0.0.1` | none, required |
| `LOG_LEVEL` | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` (any case) | `info` | `info` |
| `DATABASE_URL` | a `postgres://` or `postgresql://` URL | none, required (locally from `.env`) | none, required |

`DATABASE_URL` holds the database password, so error messages name it but never show its value.

The contact form adds six more (see [Contact form](#contact-form)). All six are required in production. Outside production each may stay unset.

| Variable | Where to get it | Unset in development and test |
|---|---|---|
| `TURNSTILE_SECRET_KEY` | Cloudflare dashboard → Turnstile → your widget's secret key. Restrict the widget to your hostnames there. | Cloudflare's always-pass test secret `1x0000000000000000000000000000000AA` |
| `RESEND_API_KEY` | Resend → API Keys: a key with **sending access** only, on a verified domain | email off |
| `CONTACT_EMAIL_FROM` | an address on that verified domain, alone or as `Name <address>` | email off |
| `CONTACT_EMAIL_TO` | where you want to receive messages | email off |
| `TELEGRAM_BOT_TOKEN` | Telegram → @BotFather → `/newbot` | Telegram off |
| `TELEGRAM_CHAT_ID` | your own chat id: send your bot a message, then read `chat.id` from `https://api.telegram.org/bot<token>/getUpdates` | Telegram off |

Email needs all three of its variables and Telegram both of its; setting only part of a group is an error. No value may contain whitespace or control characters (`CONTACT_EMAIL_FROM` may have spaces in its `Name <address>` form). Production refuses Cloudflare's three published test secrets. Error messages name these variables but never show their values. At startup the API logs which notifications are off, and warns whenever a test secret is in use: the form then has no real human check.

Owner sign-in by email adds two more. Both are required in production. Outside production set both or neither; with neither, `POST /auth/sign-in-links` answers 503. When set, they also need the three email variables above: the sign-in email uses the same Resend key and sender.

| Variable | What it is | Unset in development and test |
|---|---|---|
| `OWNER_EMAIL` | the only address a sign-in link is sent to | sign-in by email off |
| `STUDIO_URL` | the studio's address, an origin with no path (`https://MacBook-Pro.local:3002` for the home Wi-Fi command, `http://127.0.0.1:3002` for the laptop alone); every link starts with it. Production needs `https://` | sign-in by email off |

Error messages name `OWNER_EMAIL` but never show its value.

**Before the form is exposed in production:** set `NODE_ENV=production` explicitly (an unset `NODE_ENV` means development, which would start with the test secret and no notifications), and set Fastify's `trustProxy` to the proxy's address. Behind a proxy without it, every visitor has the proxy's address and shares one rate limit. Both belong to the deploy change.

```sh
PORT=abc npm start -w api
# Invalid configuration:
#   PORT must be an integer from 0 to 65535, got "abc".
```

## Logs

Logs go to stdout. In production and test, each line is one JSON object (`level`, `time`, `msg`, …) for tools like `jq` and `journalctl`. In development, they're short readable lines (pino-pretty). Database errors keep their message, code and constraint, but the parts of a Postgres error that can hold stored values or SQL (`detail`, `where`, `internalQuery`) are replaced with `[Redacted]`. The values of `Authorization`, `Cookie` and `Set-Cookie` are replaced with `[Redacted]` when code logs Fastify's request or reply headers under a `headers` key (top level or one level down; other shapes aren't covered), and logged URLs leave out the query string. A 4xx is logged as one short info line (status, path, error code, number of invalid fields); a 5xx logs the full error with its stack. `info` shows each request's start and end plus warnings and errors; use `LOG_LEVEL=debug` while chasing a bug, or `warn` for quieter logs.

```sh
NODE_ENV=production PORT=3000 HOST=127.0.0.1 npm start -w api   # JSON logs (needs dev dependencies: npm start runs tsx)
LOG_LEVEL=debug npm run dev -w api                               # more detail
```

## Stopping

On SIGTERM or SIGINT (Ctrl+C), the server stops accepting connections and lets requests already running finish. Then it closes its database connections. A request that arrives on an already open connection gets a 503 problem. Exit codes:

| Code | Meaning |
|---|---|
| `0` | Stopped cleanly after a signal. |
| `1` | Didn't start (invalid configuration, port taken), requests were still running 10 seconds after the signal, or a second signal arrived (Ctrl+C twice). |

## Endpoints

The main result of each route. `api/openapi.yaml` lists every status a route documents, including 400, 413 and 415 on the routes that take a body (see [Contract](#contract)).

| Method and path | Result |
|---|---|
| `GET /health` | 200 `{"status":"ok"}` |
| `POST /auth/sign-in-links` | 202 for any address `{"email": ...}`; only the owner's (`OWNER_EMAIL`, any case) gets an email with a link that works once, for 15 minutes. 429 with `Retry-After` after 5 emails in 15 minutes, 503 when email isn't set up or Resend fails. See [Owner sign-in](#owner-sign-in) |
| `POST /auth/sessions` | 201 `{"token", "expiresAt"}` for a link's token `{"token": ...}`, with `Cache-Control: no-store`; 400, the same for an unknown, used or expired link |
| `DELETE /auth/session` | 204: the bearer token's session ends. 401 without a valid session |
| `POST /studio/posts` | 201 draft post, `Location: /studio/posts/{id}`; 409 if a sent slug is taken. Without `slug`, the API makes one (see below); if other creates take it first on all five tries, 409 "Couldn't choose a free slug for the post. Try again." |
| `GET /studio/posts` | 200 `{"items": [...], "nextCursor": ...}`: posts of every status, without `body`, newest first by the studio date (a published post's publication, a draft's last update), 20 per page. Filters and sort: see [The studio list](#the-studio-list) |
| `GET /studio/posts/counts` | 200 `{"draft": n, "published": n}`: how many posts have each status. See [The studio list](#the-studio-list) |
| `GET /studio/posts/{id}` | 200 post, or 404 |
| `PATCH /studio/posts/{id}` | 200 post with only the sent fields changed; 404, 409 |
| `DELETE /studio/posts/{id}` | 204, or 404 if already deleted |
| `PUT /studio/posts/{id}/publication` | 200 post with `status` `published`. The first call sets `publishedAt`; a later call changes nothing. 404 |
| `DELETE /studio/posts/{id}/publication` | 204, post back to `draft`, `publishedAt` kept. Repeating it is fine. 404 |
| `PUT /studio/posts/{id}/tags` | 200 post carrying exactly the tags in `{"tags": ["Name", ...]}`. 400, 404, 409 |
| `GET /posts` | 200 `{"items": [...], "nextCursor": ...}`: published posts, newest first, 20 per page, as `{slug, title, publishedAt, tags}` (no body; `title` is `null` for a post without one). See [Paging](#paging) |
| `GET /posts/{slug}` | 200 `{slug, title, body, publishedAt, tags}` of a published post (`title` is `null` for a post without one). 404 for a draft or an unknown slug (the same answer) |
| `GET /tags` | 200 `{"items": [{slug, name, postCount}]}`: tags with published posts only |
| `GET /tags/{slug}/posts` | 200 `{"items": [...], "nextCursor": ...}` of published posts with the tag, newest first, with the same items as `GET /posts` (`title` may be `null`) and paged like it. 404 for an unknown tag or one only drafts carry (on the first page; a later page past the end is 200 with no items) |
| `POST /contact` | 202 with no body once the message is stored; 400, 413, 429, 503. See [Contact form](#contact-form) |

Post fields: `title` 1–200 characters with at least one visible one, or `null` for a post without a title (leave it out or send `null` on create; send `null` in a `PATCH` to remove it), `slug` 1–100 characters of `a-z`, digits and single hyphens (optional on create: left out, it is the title's slug, made like a tag's, or the London date of the request such as `30-december-2026` when the title gives none, with `-2`, `-3`, … added when taken), `body` up to 100 000 characters (may be empty). No field may contain the NUL character (U+0000), which Postgres can't store. `status` is `draft` or `published`. Posts are created as drafts and published with `PUT /studio/posts/{id}/publication`.

A post also has `publishedAt` (null until it is first published, and kept when it is unpublished) and `tags` (`[{slug, name}]`, sorted by lowercase name). The slug of a published post can't change: `PATCH` with another slug gets 409, until the post is unpublished.

### Owner sign-in

Every `/studio/*` route and `DELETE /auth/session` need `Authorization: Bearer <token>`, with the token from `POST /auth/sessions`; without a valid one they answer 401 with `WWW-Authenticate`. A session lasts 30 days, or ends after 7 days without use. The database keeps only hashes of link and session tokens, and logs never hold a token or the owner's address. The answer to `POST /auth/sign-in-links` doesn't say whether the address was the owner's. In every mode the API answers 421 unless `Host` is `127.0.0.1`, `localhost` or `[::1]`, so a web page can't reach it through DNS rebinding. To end every session and unused link at once, see the studio's [Signing in](../studio/README.md#signing-in).

### Paging

The public lists (`GET /posts`, `GET /tags/{slug}/posts`) come in pages, newest first.

- `limit`: how many posts per page, a whole number from 1 to 100 with no leading zero. Default 20.
- `nextCursor` in the response: pass it back as `cursor` to get the next page. It is `null` on the last page, so stop there, not when a page is shorter than `limit`.
- The cursor is opaque: don't build or read it, because its format may change. It works only on the list that issued it.
- 400 problem+json naming the parameter for: a bad `limit`, a malformed cursor or one from another list, a parameter sent twice, or any other query parameter.
- A post published or unpublished while you page may or may not show up; a post that stays published shows up exactly once.

```sh
curl -s 'http://127.0.0.1:3000/posts?limit=2'
# {"items":[...],"nextCursor":"eyJzIjoicG9zdHMiLC..."}
curl -s 'http://127.0.0.1:3000/posts?limit=2&cursor=eyJzIjoicG9zdHMiLC...'
```

### The studio list

`GET /studio/posts` pages the same way (`limit`, `cursor`, `nextCursor`), and takes these optional parameters:

| Parameter | Values | Default |
|---|---|---|
| `status` | `draft` or `published` (an unpublished post is a draft) | every status |
| `tag` | a tag slug, such as `go`; a tag no post carries gives an empty list | any tags |
| `q` | words to find in the title or body, 1 to 100 characters (see below) | no search |
| `sort` | `date`, `updatedAt`, `createdAt`, `publishedAt` or `title` | `date` |
| `order` | `desc` (newest first, or Z to A for `title`) or `asc` | `desc` |

- Sorted by `date`, each post goes by the date the studio shows for it: a published post by `publishedAt`, a draft by `updatedAt` (also a draft that was once published). Drafts and published posts share one order.
- Sorted by `publishedAt`, posts never published come last in both orders. An unpublished post keeps its date.
- Sorted by `title`, titles follow Ukrainian alphabetical order (Postgres collation `uk-x-icu`): Cyrillic before Latin, `г` before `ґ`, `и` before `і` before `ї`, case only breaking ties. Untitled posts come last in both orders.
- A studio cursor can be up to 2,048 characters, because a title sort's cursor carries the title. Public list cursors stay within 400.
- A cursor works only with the same `status`, `tag`, `q`, `sort` and `order` it came from (leaving a parameter out and sending its default are the same; `q` must be the exact same text, so `q=Sea` and `q=sea` don't share cursors). Anything else gets 400 naming `cursor`.
- A bad value, a parameter sent twice or an unknown parameter gets 400 naming it.
- A post that exists for the whole walk and isn't changed (tags included), deleted, published or unpublished shows up exactly once. Editing a draft, or unpublishing a post, moves it to the top of the default order; editing a published post doesn't, since it goes by its publication, and publishing a draft again keeps its first publication date, so it goes back to that place.

Search with `q`:

- `q` is split at whitespace, and every word must appear somewhere in the post's title or body, as part of a word or a whole one: `q=міст` finds "містом", and `q=sea%20trip` finds "trip to the sea". An untitled post is found by its body. Results keep the chosen sort.
- Only case and stress marks are ignored (`q=КИЄВІ` finds "Києві", `q=STRASSE` finds "Straße", `q=замок` finds "за́мок"), and the apostrophes `'`, `’` and `ʼ` match each other. Every other difference counts: і/ї, г/ґ, е/є, и/й and e/é are different letters.
- `%`, `_` and other characters are plain text, not wildcards. `q` matches the stored Markdown, link URLs included.
- An empty or blank `q`, one over 100 characters, one with NUL or `q` sent twice gets 400 naming `q`.

```sh
curl -s 'http://127.0.0.1:3000/studio/posts?q=%D0%BC%D1%96%D1%81%D1%82%20sea&status=draft'   # q=міст sea
```

Counts per status, for tabs such as "Drafts (3)": `GET /studio/posts/counts` gives `{"draft": n, "published": n}` for every post. It takes the list's optional `tag` and `q`, with the same rules, and then counts only the posts that match them, so a count equals the number of posts the list shows for that status. Any other parameter (`status`, `limit`, ...) gets 400.

```sh
curl -s 'http://127.0.0.1:3000/studio/posts/counts'           # {"draft":3,"published":12}
curl -s 'http://127.0.0.1:3000/studio/posts/counts?q=sea&tag=go'
```

```sh
curl -s 'http://127.0.0.1:3000/studio/posts?status=draft&tag=go&sort=createdAt&order=asc&limit=10'
# {"items":[{"id":"...","title":"...","slug":"...","status":"draft",...}],"nextCursor":"eyJzIjoic3R1ZGlv..."}
curl -s 'http://127.0.0.1:3000/studio/posts?status=draft&tag=go&sort=createdAt&order=asc&limit=10&cursor=eyJzIjoic3R1ZGlv...'
```

### Publishing and tags

```sh
# Create a draft, publish it, tag it, then read it back through the public routes.
ID=$(curl -s -X POST http://127.0.0.1:3000/studio/posts -H 'Content-Type: application/json' \
  -d '{"title":"Hello","slug":"hello","body":"First post."}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')
curl -s -X PUT http://127.0.0.1:3000/studio/posts/$ID/publication
curl -s -X PUT http://127.0.0.1:3000/studio/posts/$ID/tags -H 'Content-Type: application/json' \
  -d '{"tags":["Machine Learning","Go"]}'
curl -s http://127.0.0.1:3000/posts/hello
curl -s http://127.0.0.1:3000/tags
curl -s http://127.0.0.1:3000/tags/go/posts
curl -si -X DELETE http://127.0.0.1:3000/studio/posts/$ID/publication | head -1   # HTTP/1.1 204 No Content
```

Tag names are trimmed, their inner whitespace is collapsed, and each is 1–50 characters (counted as Unicode characters). A name's slug is its lowercase form without accents, with every run of other characters as one hyphen: "Café au lait" is `cafe-au-lait`, and "C++" and "C#" are both `c`, so they are the same tag. A name stands for the existing tag with the same slug and keeps that tag's stored name. A name needs at least one ASCII letter or digit, so Cyrillic or Japanese names are rejected for now. At most 5 different tags per post and 20 names per request; the errors name the bad item as `tags.N`, or `tags` for the count. The tag list replaces the post's whole list, and the call changes nothing when the tags are the same. Tags that no post uses stay in the database but never show on the public routes.

The public routes show published posts only. A tag that only drafts carry looks the same as an unknown tag (404).


Every response the API builds has an `X-Request-Id` header, and every log line for that request carries the same value as `requestId`. To follow a request across services, send your own `X-Request-Id`: it's reused if it's 1–200 characters of ASCII letters, digits and `_ . : + / = @ -`. Any other value is replaced with a new UUID, and the value you sent is logged once at info as `clientRequestId`. The request itself still succeeds.

```sh
curl -si -H 'X-Request-Id: my-trace-1' http://127.0.0.1:3000/health | grep -i x-request-id
# x-request-id: my-trace-1
```

Errors the API builds are `application/problem+json` (RFC 9457) with `type`, `title`, `status`, `detail`, `instance` (the request path, without the query string) and `requestId` (the same value as the `X-Request-Id` header). Invalid input returns 400 with an `errors` list of `{field, message}`, at most 20 entries (`detail` gives the total when there are more). A 4xx `detail` is never an error's own message. Fastify's client errors (bad or empty JSON, body too large, unsupported media type, wrong `Content-Length`) get a fixed text chosen by their code, a malformed URL gets `The request URL is malformed.` and an overlong URL parameter gets 414 `The request URL is too long.`; anything else gets a generic detail. Field names in `errors` are cut to 200 characters. The exception to both: malformed HTTP or oversized headers are rejected by Node's HTTP parser before the API sees a request, with a plain JSON body and no request id. The HTTP contract (every route, its parameters, bodies, status codes and error responses) is `api/openapi.yaml`; see [Contract](#contract). The behaviour behind it, with its scenarios, is in `openspec/specs/` (`posts`, `post-publishing`, `post-tags`, `tag-browsing`, `contact-form`, `contact-notifications`, `api-health`, `api-errors`, `api-logging`, `api-lifecycle`).

### Contact form

`POST /contact` takes a JSON body:

| Field | Rule |
|---|---|
| `name` | 1–100 characters, at least one visible |
| `email` | at most 254 characters, the address form browsers accept for `<input type="email">`, with a dot in the domain and no leading, trailing or double dot before the `@`. ASCII only for now |
| `message` | 1–5000 characters, at least one visible. Plain text; Markdown is stored exactly as typed and never rendered here |
| `turnstileToken` | 1–2048 characters: the token the Turnstile widget gives the page |
| `referenceCode` | optional, at most 200 characters. A hidden honeypot field: the web form hides it (CSS, `tabindex="-1"`, `autocomplete="off"`) and people leave it empty |

No field may contain NUL (U+0000), and unknown fields are rejected. Lengths count Unicode characters.

| Answer | When |
|---|---|
| 202, no body | The message is stored. Also the answer when `referenceCode` is filled, though then nothing is stored or sent. |
| 400 | A field is missing, unknown or invalid (`errors` names each one), or Cloudflare rejected the token (`errors` names `turnstileToken`: it was invalid, expired or already used). |
| 413 | The body is over 128 KiB. The largest valid body is about 90 KB, even with every character written as a `\u` escape. |
| 429 | More than 5 requests from one address in 15 minutes. `Retry-After` gives the seconds to wait. |
| 503 | The human check couldn't be done: Cloudflare didn't answer within 5 s, answered with an error, or reported a problem with our secret (logged at error level). Nothing is stored. |
| 500 | The message couldn't be stored. |

Spam protection runs in this order: the rate limit (before the body is read), the field rules, the honeypot, then Turnstile. Only then is the message stored. The rate limit is counted in memory per process, so a restart resets it. The visitor's IP address is not stored with the message. It is held in the rate limiter's memory for the window, sent to Cloudflare with the token (`remoteip`), and written to the normal request log lines as `remoteAddress`, like every request's.

After the message is stored, the API notifies the owner by email (Resend) and by Telegram, in parallel, without delaying the 202. Each is plain text holding the name, email and message; the email's reply-to is the visitor. `emailed_at` and `telegram_sent_at` record each one the service confirmed. A failed or slow notification (5 s timeout) leaves its time empty and logs one warn line with only the service and the outcome (`timeout`, `network`, `invalid-response` or `http-<status>`); nothing retries it yet. On shutdown, notifications already being sent get to finish before the database closes, within the same 10 seconds. Logs never hold the visitor's name, email or message, the token, or any key.

Messages are kept for 180 days. Each gets a `delete_after` time when it's stored, and the API deletes every message past it when it starts and then once a day, logging only how many (`expired contact messages deleted`). A failed run is logged at error level and the next day's run tries again. The copies in the owner's email and Telegram are not touched.

To delete everyone's messages from one address sooner, when someone asks (letter case doesn't matter):

```sh
docker compose exec postgres psql -U mandrii -d mandrii \
  -c "DELETE FROM contact_messages WHERE lower(email) = lower('ann@example.com');"
# DELETE 2   (the number of messages deleted)
```

An apostrophe in the address is written twice: `o'brien@example.ie` becomes `lower('o''brien@example.ie')`.

Then delete that person's emails and Telegram messages by hand. The privacy note visitors see is `docs/privacy.md`.

In development nothing needs setting up: the test secret passes every token, and both notifications are off.

```sh
npm run dev -w api
curl -si -X POST http://127.0.0.1:3000/contact -H 'Content-Type: application/json' \
  -d '{"name":"Ann","email":"ann@example.com","message":"Hello **there**","turnstileToken":"XXXX.DUMMY.TOKEN.XXXX"}' | head -1
# HTTP/1.1 202 Accepted
```

The check still calls Cloudflare's siteverify, so it needs a network connection.

## Contract

`api/openapi.yaml` is the API's OpenAPI 3.1 document, the contract other services and the web site build against. It's generated from the route schemas, so don't edit it by hand:

```sh
npm run openapi -w api            # write api/openapi.yaml from the routes
npm run openapi:validate -w api   # check it against the OpenAPI 3.1 schema
```

`npm test` fails when the committed file differs from what `npm run openapi -w api` would write, so regenerate and commit it with any route or schema change. The API doesn't serve the document; clients read the file.

## Database

PostgreSQL 18 runs in Docker from `compose.yaml` in the repo root, with two databases owned by the `mandrii` role: `mandrii` for development and `mandrii_test` for tests.

First time:

```sh
cp .env.example .env    # then replace change-me (all three places) with a password
docker compose up -d --wait
```

The password is in `.env` three times (`POSTGRES_PASSWORD` and the two URLs); keep them the same. Use only letters and digits. Other characters need care twice over: in the URLs anything outside `A-Z a-z 0-9 - . _ ~` must be percent-encoded (`@` becomes `%40`), and Compose reads `$` in `.env` as the start of a variable unless it is written `$$`.

`--wait` returns once a login to `mandrii_test` works. The port is published on `127.0.0.1:5432` only. If another Postgres already uses 5432, change the left-hand port in `compose.yaml` and in both URLs.

```sh
docker compose stop          # stop; data is kept
docker compose up -d --wait  # start again
docker compose down          # remove the container; data is kept (volume mandrii-studio_pgdata)
docker compose down -v       # DELETES all local data, including the volume
```

### Migrations

The schema changes only through migrations in `src/db/migrations/`, applied in name order:

```sh
npm run migrate    # from the repo root; applies every pending migration to DATABASE_URL
```

It prints each migration it applies, or `No pending migrations`. The whole run is one transaction: if one migration fails, nothing from that run is applied, and it exits 1. It also refuses to run if an applied migration has been deleted or renamed, or a new one sorts before one already applied. Migrations have no query time limit, but give up after waiting 5 s for a lock, so they can't stall the API.

To add one, create the next numbered file, for example `src/db/migrations/0005-add-content-hash.ts`, exporting `async function up(db: Kysely<unknown>)`. Write plain SQL with Kysely's `sql` tag, one statement per call. Rules:

- **Forward only.** There are no down migrations. To undo something, write a new migration.
- **Frozen once shared.** Once a migration is merged to `main`, or applied to any database other than the test database, never edit it: databases that already ran it won't run it again. Fix it with a new migration. Tests rebuild `mandrii_test` from empty on every run, so editing a migration that's only on your branch is fine. Nothing checks this rule automatically.
- **Self-contained.** Don't import app code: a migration must mean the same thing forever, whatever the app becomes.
- **Escape backslashes.** In a template string, `\S` becomes `S`. Write `\\S` to send `\S` to Postgres.

### Looking at the data

From the terminal, no install needed:

```sh
docker compose exec postgres psql -U mandrii -d mandrii
# \dt lists tables, \d posts describes one, \q quits
```

With a GUI (for example DBeaver, TablePlus or Postico): host `127.0.0.1`, port `5432`, user `mandrii`, password from `.env`, database `mandrii` (or `mandrii_test` for what tests leave behind).

### Resetting

`mandrii_test` is created by `db/init/01-test-db.sql`, which Postgres runs only when the volume is first created. If the volume is older than that script, `mandrii_test` is missing and `docker compose up --wait` never reports healthy. Reset with `docker compose down -v` (this deletes local data), then `docker compose up -d --wait`.

## Test and check

From the repo root:

```sh
npm test               # all workspaces
npm test -w api -- src/posts/posts.test.ts   # one file
npm run lint
npm run typecheck
```
