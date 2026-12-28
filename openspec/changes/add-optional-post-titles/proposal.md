# Proposal

## Why

The owner wants to write diary-style entries that have no title. Today every post needs a title of 1 to 200 characters, so a short entry gets a made-up one. Search and the production studio list (the next items of the studio roadmap in `docs/backlog.md`) both have to show untitled posts, so this change settles how an untitled post looks before they are built.

## What Changes

- A post's `title` may be `null`. `POST /studio/posts` accepts `title` omitted or `null`; `PATCH /studio/posts/{id}` with `"title": null` removes a title. An empty or blank title string is still rejected with 400, so "no title" has one form. The slug stays required.
- **BREAKING** (for the generated client's types only) Every post representation, owner and public, gains `displayTitle`: the title when there is one, otherwise a title made from the post. Nothing outside this repository reads the API yet.
- The made-up title is the start of the body's first sentence as plain text (Markdown formatting, links and raw HTML removed), at most 60 characters including a closing "…" when it is cut at a word boundary. When the body has no text, it is the post's date, `27 December 2026` on the London calendar: the publication date, or the creation date for a post never published.
- The API builds `displayTitle` once, for all routes, so the site and the studio show the same text. The lists carry no `body`, so an app couldn't build it there anyway.
- A database migration lets `posts.title` be NULL (the existing rule for a non-null title stays) and adds a column holding the text made from the body for untitled posts. It is computed when a post is created or changed, because parsing Markdown on every list read measured too slow (design.md §5).
- `api/openapi.yaml` and `packages/api-client` are regenerated.
- The public site uses `displayTitle` for the list links, the post's `h1`, its `<title>` and `og:title`.
- The studio list shows `displayTitle`; a made-up one is muted and read out as an untitled post.
- New API dependencies, to approve with this plan: `mdast-util-from-markdown`, `mdast-util-gfm` and `micromark-extension-gfm`. They are the Markdown parser the site already renders with (through `react-markdown` and `remark-gfm`), so the lockfile gains no new package (design.md §4).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `posts`: the title may be null (field rules, create, change, stored rules); every representation and list item gains `displayTitle`; new requirements say how a display title is made.
- `public-posts`: list items and the single post gain `title` as nullable and `displayTitle`.
- `tag-browsing`: the items of a tag's posts gain `displayTitle`.
- `api-errors`: the "Several missing fields" scenario no longer names `title`, which isn't required any more.
- `public-site`: the list, the post heading, the page title and the preview title use the display title.
- `studio-site`: the post list shows the display title, muted when it is made up.

## Out of scope

- Suggesting a slug for an untitled post (from its date): it needs the editor, so it moves to the editor change.
- An excerpt or meta description field (a separate backlog item; it would be longer than a title and have its own rules).
- Rejecting titles made only of invisible characters such as U+200B (its own backlog item).
- Search over titles and bodies, status counts and the production-ready studio list (the next studio roadmap items).
- Display titles in other languages: the date is English. The bilingual-posts item will need a display title per translation anyway, since each has its own body.
