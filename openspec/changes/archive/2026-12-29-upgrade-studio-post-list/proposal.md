# Proposal

## Why

The studio's post list is a plain list with three selects and a "Show" button, and it can't change anything. The API now has search, counts per status, and the publish, unpublish and delete routes, so the list can become the place where the owner finds a post and changes its state (roadmap item 1 in `docs/backlog.md`). It needs a component library for its menu and dialog, and a title sort that the API doesn't offer yet.

This change is list management: find, filter, sort, publish, unpublish, delete. Creating and editing posts come with the editor.

## What Changes

- **API: sort by title.** `GET /studio/posts` accepts `sort=title`, in Ukrainian alphabetical order (Cyrillic before Latin, `г` before `ґ`), with untitled posts last in both orders. A title sort's cursor carries the title, so studio cursors may be up to 2,048 characters. Public list cursors keep their 400-character limit.
- **Studio shell.** On a laptop, a left rail lists the studio's sections (only Posts for now; contact messages, meetups, videos, texts and links come later). Phones get a bottom navigation bar when the second section arrives; until then they show no section navigation.
- **Studio layout and look.** Light and spacious, held together by hairlines and whitespace instead of frames. On a laptop, a status panel lists All, Drafts and Published with counts, next to a bold heading, a toolbar and the table. Table rows have one height: long titles end with an ellipsis, and up to three tags show with "+N". On a phone the page is designed for the phone: a large heading, search with a sort button, status tabs, and compact rows (title, status and date) whose details and actions open in a bottom sheet. Slate neutrals with a bright orange accent replace today's blue, in light and dark (design.md §7).
- **Search.** A search field filters the list as the owner types, kept in the address as `q`. A blank search is not sent.
- **Counts follow the search.** The count beside each status is for the current search and tag, so it matches what choosing that status shows.
- **Table.** Columns: title (with tags and, for an untitled post, its slug), status badge, updated, created, published, and a "…" menu. Title and the three dates sort from their headers. Status doesn't, because the statuses already filter by it. On phones, a sort button opens the sort choices in a bottom sheet.
- **Titles are text for now.** They stop linking to `/posts/{id}`, which is a 404 until the editor exists. The editor change adds the link.
- **Relative dates.** "3 hours ago", "4 days ago", then the date for anything older than a week. The exact London date and time is in the accessible name, shown on hover on a laptop, and shown in the post's bottom sheet on a phone.
- **Row actions in the "…" menu.** View on site (published posts only, opens the public site), Publish or Unpublish, and Delete, which asks for confirmation in a dialog naming the post. The row updates at once (optimistic) and is busy until the API answers. Success is announced; on failure the row goes back and an error names the post.
- **"No results" names the search:** "No posts match "sea walk"."
- **Removed:** the old status, sort and order selects and the "Show" button, and the rule that the list works without JavaScript. The studio uses plain HTML and CSS where they do the job just as well, and JavaScript where it makes the page better.
- **Components:** shadcn/ui on Base UI, added with the shadcn CLI, with Lucide icons (design.md §1 lists the packages).

## Out of scope

- Sorting by status (the statuses already filter by it).
- The "New post" button and the title link to the post (they wait for the editor), and a phone navigation bar (it waits for a second studio section; `docs/backlog.md`).
- Stat cards, checkboxes and bulk actions, folders, avatars.
- A trash or undo for delete (already a backlog item).
- A tag dropdown (needs `GET /studio/tags`, already a backlog item) and a theme toggle (roadmap item 2).
- Optimistic counts: the counts update when the list is read again after the API confirms.
- Rejecting control characters in titles (a separate API rule; noted in the backlog).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `posts`: the studio list can sort by title, and studio cursors get their own length limit; the bad-sort-value scenario stops using `title` as its example.
- `studio-site`: the list's layout, statuses and counts, sorting, search, dates, empty states, row actions and their pending, focus and error behaviour; titles without links; the no-JavaScript requirement goes.

## Impact

- `api/`: the studio list sort and its cursor (`api/src/posts/`), `api/openapi.yaml` (`sort` enum, studio `cursor` maxLength), regenerated `packages/api-client`. Public routes and `web/` are unchanged.
- `studio/`: most of `src/app/`, `src/list/query.ts`, `src/format/date.ts`, `src/api/posts.ts`, new Server Actions, `src/components/ui/` (shadcn), `globals.css` and a vendored subset of shadcn's Tailwind variants, `tsconfig.json` (`@/*` alias), the e2e fake API (it gains state for row actions), `README.md`, `PRODUCT.md`.
- New studio variable `SITE_URL` (the public site's address, for View on site), set in the documented dev command.
- New studio packages (design.md §1), approved by the owner.
