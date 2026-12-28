# Proposal

## Why

The owner wants to write diary-style entries that have no title. Today every post needs a title of 1 to 200 characters, so a short entry gets a made-up one. Search and the production-ready studio list (the next items of the studio roadmap in `docs/backlog.md`) both have to show untitled posts, so this change settles how an untitled post looks before they are built.

## What Changes

- A post's `title` may be `null`. `POST /studio/posts` accepts `title` omitted or `null`; `PATCH /studio/posts/{id}` with `"title": null` removes a title. An empty or blank title string is still rejected with 400, so "no title" has one form. The slug stays required.
- **BREAKING** (for the generated client's types only) `title` is `string | null` in every post response, owner and public. Nothing outside this repository reads the API yet.
- A database migration lets `posts.title` be NULL; the existing rule for a non-null title stays.
- An untitled post is named by its date, the way diary apps and microblogs name entries. On the site, the date (`27 December 2026`, London calendar) is its heading, its `<title>` and its `og:title`, and isn't repeated below the heading; in the home list the date is the link.
- In the studio list, an untitled post's link is its date, in italics and the muted colour, followed by its slug, so the owner can tell posts apart.
- `api/openapi.yaml` and `packages/api-client` are regenerated.
- `docs/backlog.md`: the slug suggestion for untitled posts moves to the editor change.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `posts`: the title may be null (representation, field rules, create, change, stored rules).
- `public-posts`: list items and the single post may have `title` null.
- `tag-browsing`: the items of a tag's posts may have `title` null.
- `api-errors`: the "Several missing fields" scenario no longer names `title`, which isn't required any more.
- `public-site`: an untitled post is headed, listed and titled by its date.
- `studio-site`: an untitled post is listed by its date and slug, styled so it reads as untitled.

## Out of scope

- A title made from the body, by rules or by a model. Untitled posts are named by their date instead (design.md §3). A "Suggest a title" button for the editor, through the Studio AI service, is a backlog item.
- An excerpt, and with it an `og:description` for link previews (existing backlog item).
- Suggesting a slug for an untitled post: it needs the editor.
- Rejecting titles made only of invisible characters such as U+200B (its own backlog item).
- Search over titles and bodies, status counts and the production-ready studio list.
