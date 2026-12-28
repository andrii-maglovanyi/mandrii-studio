# Design

## Context

See proposal.md for why. What shapes the approach:

- `posts.title` is `text NOT NULL` with `CHECK (char_length(title) <= 200 AND title ~ '\S')` (migration 0001). The API schema is `Title` in `api/src/posts/schemas.ts` (`minLength: 1`, `maxLength: 200`, `visibleNoNul`), and `problem.ts` gives `title` a readable pattern message.
- Five responses carry a title: the owner post, the owner list item, the public list item, the public post and the tag's list item.
- The site formats dates as `27 December 2026` on the London calendar (`web/src/format/date.ts`); the studio as `28 Dec 2026, 14:05` (`studio/src/format/date.ts`).
- `web/` and `studio/` use the client generated from `api/openapi.yaml` (`packages/api-client`), and `npm test` fails when the contract or the client is out of date. Next's `openGraph.title` type doesn't accept `null`, so the site's post page must handle a null title in the same commit that makes the public `title` nullable.

## Goals / Non-Goals

**Goals:**

- "No title" has exactly one representation in the API and the database.
- An untitled post has a clear, stable name on the site and in the studio, with no made-up text.

**Non-Goals:**

- Making a title from the body (§3).
- Changing how titled posts behave, or the title limits.

## Decisions

### 1. "No title" is `null`, in the API and in the database

`title` is `null` (SQL `NULL`) when a post has none. An empty or blank string stays a 400 and a database error, as today.

Why: `null` is how JSON and SQL say "no value", and it is how this API already says it (`publishedAt` of a post never published, `nextCursor` on the last page). Ghost's Content API does the same for optional text: `custom_excerpt`, `meta_title` and `og_title` are `null` when unset ([Ghost posts](https://docs.ghost.org/content-api/posts)). An empty string would give two spellings of one state (`""` and, inevitably, `"   "`), every reader would have to treat both as missing, and the database check `title ~ '\S'` would have to be loosened to let `''` through.

Alternatives: empty string (rejected above); a separate `hasTitle` flag (two fields that can disagree).

The editor's empty title field will send `null`; turning `""` into `null` is the form's job, not the API's. Accepting `""` as "no title" would hide client bugs, the same reason the API rejects unknown fields instead of dropping them.

### 2. Requests: omit or `null` on create, `null` removes on change

- `POST /studio/posts`: `title` may be omitted or `null`; both create an untitled post. `slug` and `body` stay required.
- `PATCH /studio/posts/{id}`: `"title": null` removes the title; leaving `title` out leaves it alone. This is JSON Merge Patch's rule that `null` means "remove" ([RFC 7396 §1](https://www.rfc-editor.org/rfc/rfc7396#section-1)). `slug` and `body` can't be null (400), because neither can be removed.

Schema shape: the request `title` becomes one schema with `type: ['string', 'null']` plus the existing string keywords, not `anyOf` of a string and a null. JSON Schema applies `minLength`, `maxLength` and `pattern` to strings only, so `null` passes them, and Ajv (with `allErrors`) reports one error for a bad title instead of one per branch plus an `anyOf` error. A quick check with the API's Ajv: `null` and `"ok"` pass, `42` gives one `type` error, `"  "` one `pattern` error. TypeBox writes a union only as `anyOf`, so the schema is written as plain JSON Schema (`Type.Unsafe<string | null>({...})`), and the OpenAPI document shows the same `type` array. If Ajv's strict mode warns about union types, its `allowUnionTypes` option is the documented switch. `minLength: 1` can go: `visibleNoNul` already needs one visible character, and dropping it makes `""` give one error instead of two.

Responses keep `title` present with `null`, never omitted, like `publishedAt`: the post specs list exact fields.

### 3. An untitled post is named by its date, not by its text

The site and the studio name an untitled post by its date. Nothing is made from the body.

Why:

- It is how diary entries are named. Diary apps such as Day One lead with the date; microblogs such as micro.blog and Mastodon give short posts no title and name the permalink by its date.
- A title made from the first sentence would sit right above that same sentence on the post page, so the reader reads the opening twice; in a list, a cut-off sentence ending in `…` reads as a badly written title.
- It needs no Markdown parser, no stored copy of the text and no rules for cutting sentences. The first plan of this change did that, and parsing on every list read measured too slow (up to 36 ms per post for nested Markdown under Node 26.15), which would have meant storing the result on every write.

Alternatives considered:

- **A title made from the first sentence**, built by the API with the site's Markdown parser (`mdast-util-from-markdown` and the GFM extensions) and stored on write. Rejected for the reasons above.
- **A title written by a model.** It should be a suggestion the owner accepts in the editor, not text published on its own, and a model on the one cheap host costs memory and speed for a small gain. Added to the backlog for the editor and the Studio AI service.
- **No name at all** (an empty heading). Every page still needs a `<title>`, and a list needs link text.

Costs, accepted:

- **A shared link to an untitled post previews as "27 December 2026"**, with no hint of the content. An `og:description` from an excerpt would fix it; that is the existing excerpt backlog item, which brings back the Markdown-to-text question when it is needed.
- **Two entries on one day get the same name.** Their slugs still differ. If it matters later, the time can be added.

### 4. The date and its format

- **Site:** the publication date, because only published posts appear there, in the site's existing format and time zone (`formatDate` in `web/src/format/date.ts`, `27 December 2026`, `Europe/London`). Inside the `h1` it is a `<time>` with `dateTime` set to `publishedAt`, like the date line of titled posts. The date line below the heading is left out, so the date shows once; the tags keep their place.
- **Studio:** the publication date, or the creation date for a post never published, as `27 December 2026` in `Europe/London`, a new long format beside the studio's existing date-and-time one. The row's own date line ("Updated 28 Dec 2026, 14:05") stays, because it shows the date the list is sorted by, which is a different date. An unpublished post keeps its first publication date, as the studio already shows it.
- The date is formatted by each app, not by the API: both already format dates, the API keeps returning data rather than text for display, and the site's date line and its heading can't drift apart.

### 5. The studio row

An untitled post's link text is the date, in italics and `text-muted-foreground` (an existing token), so it differs from a title by more than colour ([WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)). A visually hidden "Untitled: " (Tailwind's `sr-only`) starts its accessible name. The slug follows in muted text, because two untitled posts from one day would otherwise look the same; the owner chose the slug, so it says which post it is. The production-ready studio list may restyle this and add an excerpt line.

### 6. Migration 0005

`0005-make-post-title-optional.ts`: `ALTER TABLE posts ALTER COLUMN title DROP NOT NULL`. The check `posts_title_format` stays unchanged: a check on `NULL` is unknown, which Postgres treats as passing ([CHECK constraints](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-CHECK-CONSTRAINTS)), so NULL is allowed and `''` and `'   '` are still rejected. Forward-only like the others; no data changes. `title` becomes `string | null` in `api/src/db/types.ts` in task 2.1, together with the store types and mappings, so every commit type-checks.

### 7. Slug suggestion and title suggestions go to the backlog

The roadmap line "for an untitled post the studio suggests one from the date" needs a form that creates posts; the studio has none yet, so it becomes an editor backlog item. A "Suggest a title" button through the Studio AI service is a separate backlog item.

## Risks / Trade-offs

- [A client treats `title` as always a string] → The generated types make it `string | null`, so `web/` and `studio/` fail to type-check until they handle it; there are no other clients.
- [Link previews of untitled posts say little] → §3; the excerpt item fixes it.
- [The site's heading and the studio's name for a draft can differ] → A draft isn't on the site; once published, both use the publication date.

## Migration Plan

Run `npm run migrate` (0005) before starting the new API; the API is local only today, so there is no deploy step. Rolling back would mean a new forward migration that sets a title on untitled posts and restores `NOT NULL`; none is planned.
