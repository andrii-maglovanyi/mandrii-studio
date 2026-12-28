# Design

## Context

See proposal.md for why. What shapes the approach:

- `posts.title` is `text NOT NULL` with `CHECK (char_length(title) <= 200 AND title ~ '\S')` (migration 0001). The API schema is `Title` in `api/src/posts/schemas.ts` (`minLength: 1`, `maxLength: 200`, `visibleNoNul`), and `problem.ts` gives `title` a readable pattern message.
- Five responses carry a title: the owner post, the owner list item, the public list item, the public post and the tag's list item. Three of them are lists, and **no list returns `body`** (`StudioPostSummary`, `PostSummary`). Whatever builds a title from the body therefore has to run where the body is: in the API.
- The site renders bodies with `react-markdown` 10.1.0 and `remark-gfm` 4.0.1 (`web/src/markdown/post-body.tsx`), with raw HTML skipped and images replaced by their alt text (public-site spec). Both rest on `micromark` and `mdast-util-from-markdown`.
- Dates on the site are `27 December 2026` on the London calendar (`web/src/format/date.ts`, `en-GB`, `dateStyle: 'long'`, `Europe/London`).
- `web/` and `studio/` use the client generated from `api/openapi.yaml` (`packages/api-client`), and `npm test` fails when the contract or the client is out of date.

## Goals / Non-Goals

**Goals:**

- One rule for how an untitled post is named, applied in one place, so the site, the studio and later clients (search results, the publisher) show the same text.
- "No title" has exactly one representation in the API and the database.

**Non-Goals:**

- Storing the date part of the made-up title. Only the text from the body is stored (§5); the date is formatted on read.
- Locale-aware display titles (§6).
- Changing how titled posts behave, or the title limits.

## Decisions

### 1. "No title" is `null`, in the API and in the database

`title` is `null` (SQL `NULL`) when a post has none. An empty or blank string stays a 400 and a database error, as today.

Why: `null` is how JSON and SQL say "no value", and it is how this API already says it (`publishedAt` of a post never published, `nextCursor` on the last page). Ghost's Content API does the same for optional text: `custom_excerpt`, `meta_title` and `og_title` are `null` when unset, next to a derived `excerpt` ([Ghost posts](https://docs.ghost.org/content-api/posts)). An empty string would give two spellings of one state (`""` and, inevitably, `"   "`), every reader would have to treat both as missing, and the database check `title ~ '\S'` would have to be loosened to let `''` through.

Alternatives: empty string (rejected above); a separate `hasTitle` flag (two fields that can disagree).

The editor's empty title field will send `null`; turning `""` into `null` is the form's job, not the API's. Accepting `""` as "no title" would hide client bugs, the same reason the API rejects unknown fields instead of dropping them.

### 2. Requests: omit or `null` on create, `null` removes on change

- `POST /studio/posts`: `title` may be omitted or `null`; both create an untitled post. `slug` and `body` stay required.
- `PATCH /studio/posts/{id}`: `"title": null` removes the title; leaving `title` out leaves it alone. This is JSON Merge Patch's rule that `null` means "remove" ([RFC 7396 §1](https://www.rfc-editor.org/rfc/rfc7396#section-1)). `slug` and `body` can't be null (400), because neither can be removed.
- `displayTitle` is read-only: sending it is an unknown field, so 400 (the request schemas already reject unknown fields).

Schema shape: the request `title` becomes one schema with `type: ['string', 'null']` plus the existing string keywords, not `anyOf` of a string and a null. JSON Schema applies `minLength`, `maxLength` and `pattern` to strings only, so `null` passes them, and Ajv (with `allErrors`) reports one error for a bad title instead of one per branch plus an `anyOf` error. A quick check with the API's Ajv: `null` and `"ok"` pass, `42` gives one `type` error, `"  "` one `pattern` error. TypeBox writes it with `Type.Union` only as `anyOf`, so the schema is written as plain JSON Schema (`Type.Unsafe<string | null>({...})`), and the OpenAPI document shows the same `type` array. If Ajv's strict mode warns about union types, its `allowUnionTypes` option is the documented switch. `minLength: 1` can go: `visibleNoNul` already needs one visible character, and dropping it makes `""` give one error instead of two.

Responses keep `title` present with `null`, never omitted, like `publishedAt`: the post specs list exact fields.

### 3. The API builds `displayTitle`, a separate field, for every route

Every representation gains `displayTitle: string`: the title, or the made-up one. `title` keeps the raw value, so the studio can tell a made-up title apart (to mute it) and the editor can show an empty field.

Why in the API:

- The lists carry no body, so the apps couldn't build it from the body without the API sending bodies in lists, which the studio-list change removed on purpose (a page of 100 posts could carry 10 MB).
- One implementation: the site, the studio, search results and the publisher show the same text and can't drift.
- It's common practice: Ghost returns a derived `excerpt` beside the raw `custom_excerpt` ([Ghost posts](https://docs.ghost.org/content-api/posts)), and WordPress builds excerpts on the server from the content ([`wp_trim_excerpt`](https://developer.wordpress.org/reference/functions/wp_trim_excerpt/)).

Alternatives:

- Each app builds it: impossible for lists without bodies, and two copies of the rules otherwise.
- Make `title` itself always a string (filled in when empty): the studio couldn't tell a made-up title from a real one, and a round trip through the editor would save the made-up text as a real title.
- A body-only field (`excerpt`) and the date fallback in each app: the apps would each have to repeat "title, else excerpt, else the date in this format", which is the consistency the change is for. A real excerpt (longer, for meta descriptions) is its own backlog item with other rules.

The field name `displayTitle` says what it is for: show it wherever the post needs a name.

### 4. Markdown becomes plain text through the site's own parser

The made-up title must be the text a reader sees, so `**Big** news` gives "Big news" and `[the site](https://…)` gives "the site". The API parses the body with `mdast-util-from-markdown` and the GFM extensions (`micromark-extension-gfm`, `mdast-util-gfm`), the same parser and versions `react-markdown` and `remark-gfm` use for the site, and walks the syntax tree:

- Takes the first `paragraph` or `heading` with visible text, in document order, looking inside `blockquote` and `list` items too.
- Text comes from `text` and `inlineCode` values and image `alt`. Links and emphasis give their children's text. `html` nodes give nothing, which matches the site's `skipHtml`: an inline `<b>` is dropped but the text after it stays, and an HTML block (its own `html` node) is dropped whole. `code` blocks, `table`, `footnoteReference` and `definition` nodes give nothing. A footnote marker gives a `footnoteReference` only when its definition is inside the parsed text; otherwise the parser leaves `[^1]` as ordinary text, which is also what the site shows, so the title keeps it (checked with the pinned versions). `break` gives a space.
- Character references (`&amp;`) and backslash escapes are already resolved by the parser.

New dependencies, for approval: `mdast-util-from-markdown` 2.1.0, `mdast-util-gfm` 3.1.0 and `micromark-extension-gfm` 3.0.0 in `api/package.json`, pinned like `web/`'s Markdown packages. Each is already in `package-lock.json` at that version (through `react-markdown` and `remark-gfm`), so no new package is downloaded and `npm audit` sees nothing new. They are maintained by the unified collective, ESM-only (the API is ESM) and ship their own types.

Alternative: regular expressions over the source. They would disagree with the site on the cases CommonMark spends most of its rules on: `*` as emphasis or as a literal (`2 * 3 * 4`), escapes, entities, nested emphasis, autolinks, reference links, and HTML blocks versus inline HTML. A title showing `**` or `&amp;` is the bug this avoids. `unified` with `remark-parse` would also work, but adds a processor layer the API doesn't need.

### 5. First sentence, at most 60 characters, made on write and stored

The algorithm, in one pure function (`api/src/posts/display-title.ts`, unit tested without a database):

1. Read the first 2 000 Unicode code points of the body (not UTF-16 units: `Array.from`, or an iterator, not `slice`).
2. Parse and take the text of the first prose block (§4). Collapse whitespace runs, line breaks included, to one space and trim.
3. Keep the first sentence, found with `Intl.Segmenter` with `granularity: 'sentence'`, which implements Unicode sentence boundaries ([UAX #29](https://www.unicode.org/reports/tr29/#Sentence_Boundaries)) and is built into Node: no dependency, and it handles `!`, `?`, `…`, quotes and Cyrillic.
4. Drop one final `.`; keep `?`, `!` and `…`.
5. Count graphemes (`Intl.Segmenter` again), so an emoji or a letter with a combining accent is never split. At most 60, `…` included: a longer sentence keeps the whole words that fit in 59 (cut at the last space at or before grapheme 60, so a word ending exactly at 59 stays), strips trailing spaces and the punctuation `,;:—-`, and adds `…` (U+2026). A first word longer than 59 keeps its first 59.
6. If nothing is left (no prose block, or a sentence such as `.` that step 4 empties), the result is `''` and the date is used (§6).

Why 60: the user's range was 60 to 80. Moz finds titles of 51 to 60 characters are the ones Google rewrites least, and that about 90% of titles under 60 display uncut ([Moz, title tags](https://moz.com/learn/seo/title-tag)). The `<title>` adds ` · Mandrii` (10 characters), so a display title of at most 60 becomes a page title of at most 70, where the site name is what gets cut first. As an `h1` and in list rows, 60 characters is one or two lines.

**Stored, because parsing on read is too slow for lists.** Measured with the pinned packages under Node 26.15 (`engines` asks for 26 or later), parsing 2 000 code points takes about 0.7 ms for plain prose, 5 ms for a table and 36 ms for deeply nested quotes and lists (`> - > - …`); a 500-code-point window cuts those to 0.2, 1 and 3 ms. A page of 100 untitled posts parsed on read could hold the event loop for up to 3.6 seconds, or 0.3 seconds with the smaller window, which would also find less text. Parsing on write costs one post per request, at most about 40 ms, on routes only the owner calls.

So `posts` gets a column `title_from_body`: the function's text result (`''` when the body gives none) for a post without a title, and NULL for a post with one. A check keeps the two in step: `(title IS NULL) = (title_from_body IS NOT NULL)`.

- `create` computes it when `title` is null.
- `update` already locks the post (`withLockedPost`); it reads the current `title` and `body` there, merges the changes, and sets `title_from_body` from the result: computed when the post ends up untitled, NULL when it ends up titled. A `PATCH` of an untitled post's slug recomputes the same value, which is cheap enough not to special-case.
- Publication, unpublication and tags don't change title or body, so they leave it alone. The date part of `displayTitle` depends on `publishedAt`, so it is formatted on read (§6): publishing an empty untitled post changes its display title in the publication response with no stored change.
- Every read selects `title`, `title_from_body`, `published_at` and `created_at`; no list reads the body.

Ghost does the same: it stores a `plaintext` copy of each post on write and derives the excerpt from it on read.

Cost of storing: a rule change later must recompute the untitled posts. Migrations copy their rules instead of importing app code, so that would be a small one-off command beside the change that needs it; none is built now.

Alternatives: parse on read (measured above); a smaller window on read (still 0.3 s in the worst case, and less text found); a generated column (Postgres can't run the Markdown parser).

Known limits, accepted:

- `Intl.Segmenter` doesn't know abbreviations: "I met Dr. Smith" gives "I met Dr". A title starting "Dr." is rare in a diary, and the owner can type a title.
- Only the first 2 000 code points count. A reference link or footnote defined later in the body shows as literal brackets if its definition falls outside them, and a post whose first prose comes after 2 000 code points of code gets its date.

### 6. The date fallback: London calendar day, in English

A post with no title and no text gets `27 December 2026`: `publishedAt` when set, otherwise `createdAt`, formatted as the site formats dates (`en-GB`, `dateStyle: 'long'`, `Europe/London`). A draft shows its creation day; once published it shows its publication day, the date readers see; an unpublished post keeps its first publication day, as in the studio list.

Why London: every date the site and the studio show is on the London calendar (public-site "Dates show the London calendar day", studio-site "Dates show London date and time"); a title on another day than the date under it would look wrong.

Why the API formats a date: the alternative is the apps doing the date part (§3, rejected). The cost is English text from the API. When bilingual posts arrive, each translation has its own body, so the display title will be per language anyway; the date's language moves with it then. The format is a code constant beside the function, a copy of `web/src/format/date.ts`'s, because services don't share code.

### 7. Migration 0005

`0005-make-post-title-optional.ts`, in one migration:

- `ALTER TABLE posts ALTER COLUMN title DROP NOT NULL`. The check `posts_title_format` stays unchanged: a check on `NULL` is unknown, which Postgres treats as passing ([CHECK constraints](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-CHECK-CONSTRAINTS)), so NULL is allowed and `''` and `'   '` are still rejected.
- `ADD COLUMN title_from_body text` with `CONSTRAINT posts_title_from_body_matches CHECK ((title IS NULL) = (title_from_body IS NOT NULL))`.

Forward-only like the others. No data changes: every existing post has a title, so NULL in the new column already satisfies the check. In `api/src/db/types.ts`, `title_from_body` arrives with the migration (task 1.1); `title` becomes `string | null` in task 3.1 together with the store types and mappings, so every commit type-checks.

### 8. The apps

- **web**: list links, the post `h1`, `<title>` and `og:title` use `displayTitle`. A made-up title looks like any other: on the site it is the post's name.
- **studio**: the row link shows `displayTitle`. When `title` is null it is italic and uses `text-muted-foreground` (an existing token), so sighted readers see a difference beyond colour ([WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)), and it starts with a visually hidden "Untitled: " for screen readers. The redesigned production studio list keeps the rule and may restyle it.

### 9. Suggesting a slug from the date moves to the editor change

The roadmap line "for an untitled post the studio suggests one from the date" needs a form that creates posts; the studio has none yet. `docs/backlog.md` gets it as an item for the editor change.

## Risks / Trade-offs

- [A display title changes when the body's first sentence changes, so an untitled post's `<title>` and preview text move with edits] → Expected for a made-up title; the owner gives a post a title to fix it. The slug, the post's address, doesn't change.
- [The made-up title can be the same for two posts (two entries starting "Morning walk.")] → Titles aren't unique today either; the slug is the identity.
- [ICU's sentence rules could change between Node versions] → The unit tests pin the cases in the spec; a Node upgrade that changes them fails the suite.
- [The API now depends on the same Markdown parser as the site, in two places] → Same versions from one lockfile; a Dependabot bump of `remark-gfm` raises the shared packages for both. A test in the API pins the inline-HTML case against the site's rule.
- [A stored `title_from_body` goes stale if a write path forgets it] → The database check rejects an untitled post without it and a titled post with it; only `create` and `update` write title or body, and both have tests that read the value back through every route.
- [A pathological body makes a write slow (about 36 ms at 2 000 code points)] → One post per request, owner routes only; the 2 000 window bounds it.
- [English date text from the API] → §6; revisited with bilingual posts.

## Migration Plan

Run `npm run migrate` (0005) before starting the new API; the API is local only today, so there is no deploy step. Rolling back would mean a new forward migration that sets a title on untitled posts and restores `NOT NULL`; none is planned.
