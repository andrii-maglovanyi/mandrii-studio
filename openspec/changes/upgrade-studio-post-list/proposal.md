# Proposal

## Why

The studio's post list is a plain list with three selects and a "Show" button, and it can't change anything. The API now has search, counts per status, and the publish, unpublish and delete routes, so the list can become the place where the owner finds a post and acts on it (roadmap item 1 in `docs/backlog.md`). It needs a real component library first, and a title sort that the API doesn't offer yet.

## What Changes

- **API: sort by title.** `GET /studio/posts` accepts `sort=title`, in Ukrainian alphabetical order (Cyrillic before Latin, `г` before `ґ`), with untitled posts last in both orders. A title sort's cursor carries the title, so `cursor` may be longer than its current 400 characters.
- **Studio layout.** On a laptop, a sidebar lists All, Drafts and Published, each with its count, next to the page title, a toolbar and a table. Below laptop width, the statuses become a row of tabs and each post becomes a stacked row.
- **Search.** A search field in the toolbar filters the list as the owner types, kept in the address as `q`. A blank search is not sent.
- **Counts follow the search.** The counts beside the statuses are for the current search and tag, so a count always matches what clicking it shows.
- **Table.** Columns: title (with tags and, for an untitled post, its slug), status badge, updated, created, published, and a "…" menu. Title and the three dates sort from their headers; status doesn't, because the sidebar already splits it. On phones, a sort select replaces the headers.
- **Relative dates.** "3 hours ago", "4 days ago", then the date for anything older than a week, with the exact London date and time on hover.
- **Row actions in the "…" menu.** View on site (published posts only, opens the public site), Publish or Unpublish, and Delete, which asks for confirmation in a dialog naming the post. The row updates at once (optimistic); if the API call fails, the row goes back and an error names the post.
- **"No results" names the search:** "No posts match "sea walk"."
- **Removed:** the old status, sort and order selects and the "Show" button. The rule that the whole list works without JavaScript is narrowed: reading and navigating still work without it (they are links and a GET form, which cost nothing), but the row menu and the dialog need it.
- **Components:** shadcn/ui on Base UI, added with the shadcn CLI, with Lucide icons. New packages: `@base-ui/react`, `class-variance-authority`, `cn`, `lucide-react` and `tw-animate-css`.

## Out of scope

- Sorting by status (the sidebar filters by it).
- The "New post" button and the icon rail: both wait for the editor and a second studio section (noted in `docs/backlog.md`).
- Stat cards, checkboxes and bulk actions, folders, avatars.
- A trash or undo for delete (already a backlog item).
- The post page (`/posts/{id}` stays a 404 until the editor).
- A tag dropdown (needs `GET /studio/tags`, already a backlog item), a theme toggle (roadmap item 2).
- Showing counts change before the API confirms: they update when the list is read again.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `posts`: the studio list can sort by title; the bad-sort-value scenario stops using `title` as its example.
- `studio-site`: the list's layout, status filter, sorting, search, counts, dates, empty states and row actions; which parts must work without JavaScript.

## Impact

- `api/`: the studio list sort and its cursor (`api/src/posts/`), `api/openapi.yaml` (`sort` enum, `cursor` maxLength), regenerated `packages/api-client`.
- `studio/`: most of `src/app/`, `src/list/query.ts`, `src/format/date.ts`, `src/api/posts.ts`, new Server Actions and `components/ui/` (shadcn), `globals.css` tokens, the e2e fake API (it gains state for the row actions), `README.md`, `PRODUCT.md`.
- New studio variable `SITE_URL` (the public site's address, for View on site).
- Five new packages in `studio/package.json` (see design.md §1).
