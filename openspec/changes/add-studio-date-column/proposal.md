# Proposal

## Why

The studio list has three date columns (Updated, Created, Published) and eight sort choices, but the owner needs one date per post: when the public saw it, or for a draft when it last changed. Three columns take width from the title and make every row harder to scan. WordPress's post list shows one Date column for the same reason. The rules were agreed on 2026-12-29 (`docs/backlog.md`, "Studio Date column").

## What Changes

- The API's `GET /studio/posts` gets a new `sort` value, `date`: a published post by `published_at`, a draft by `updated_at`, one mixed order with `id` breaking ties and the same paged cursor as the other sorts. **BREAKING** for a client relying on the default: `date` becomes the default, replacing `updatedAt` (the studio is the only client). `updatedAt`, `createdAt`, `publishedAt` and `title` stay. Cursors issued for the old default stop working, and the studio already answers that with its "page link no longer works" message.
- The studio's table has one Date column instead of Updated, Created and Published: a published post shows its publish date with no label ("3 days ago"), and a draft "Updated 2 hours ago". Phone rows read `Published · 3 days ago` and `Draft · Updated 2 hours ago`, whatever the sort.
- Sorting in the studio is Title and Date only. Date is the default, newest first. A title sort still shows the Date column. The phone's sort sheet has four choices instead of eight.
- The address uses the API's name, `sort=date`, and leaves it out as the default. `sort=updatedAt`, `sort=createdAt` and `sort=publishedAt` in the address count as invalid, like any other unknown value (the studio isn't deployed, so no saved links exist outside local history).
- The phone's post sheet shows Published (for a published post) or First published (for a draft that was once published), then Updated. Created leaves the list and the sheet. "Not published" no longer appears anywhere: a never-published draft has no publication line.
- An untitled draft is named by its creation date, also when it was once published; an untitled published post keeps its publication date. Today a once-published draft is named by its first publication.
- The table needs less width, so the compact-rows threshold drops from 47.5 rem to 38 rem (Title 16 + Status 7.5 + Date 11.5 + menu 3).
- Added during apply at the owner's request: on a laptop the search field fills the toolbar row (at least 44 rem without a tag) and gives way to the tag chip, which matches the field's height and text; on a phone the chip gets a row of its own; a phone row's status lines up with its date (design.md §9).
- Spec only: "Row actions show progress and keep focus" gains the rule the code already follows, that a result leaves focus alone when the owner moved it while the action waited (for example into another row's dialog).

Out of scope:

- An index for the date sort (not needed at this size; see design.md).
- The created date in the post's details, which arrives with the editor.
- Other items in `docs/backlog.md`: the minimatch advisory, the old mockups' `location.search` check, e2e speed, and the two Impeccable P3s.
- Toasts, dialogs, the theme and the row menu's actions, which stay as they are.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `posts`: "Studio list sorting" gains the `date` sort and its new default; "Studio list is paged", "List posts", "Studio list search" and "Studio list paging parameters are checked" change their default-order wording and scenarios.
- `studio-site`: the list's dates, columns, untitled drafts' names, sorting, phone sort sheet and post sheet, the bad-link examples, the Title width threshold, and the focus rule for row actions.

## Impact

- API: `api/src/posts/schemas.ts`, `studio-routes.ts` (default), `postgres-store.ts` (the date expression and its cursor), `api/openapi.yaml` (regenerated), `packages/api-client` (regenerated). No migration.
- Studio: `studio/src/list/query.ts`, `rows.ts`, `studio/src/format/date.ts`, `studio/src/app/post-list.tsx`, `row-menu.tsx`, `sort-sheet.tsx`, the fake API (`studio/e2e/fake-api.ts`) and the e2e and unit tests that name the old columns and sorts, including `studio/e2e/text-size.test.ts`.
- No new dependency.
