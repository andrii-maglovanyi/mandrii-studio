# Design

## Context

See proposal.md for why. The rules were agreed on 2026-12-29 and are recorded in `docs/backlog.md`; the owner settled the remaining questions in explore on 2026-12-30:

- The sort value is `date`, in the API and in the studio's address.
- `sort=updatedAt`, `sort=createdAt` and `sort=publishedAt` in the studio's address count as invalid links.
- The phone sheet reads "Published" for a published post and "First published" for a once-published draft, then "Updated"; a never-published draft has no publication line.
- The focus rule from polish-studio-list goes into the spec in this change.
- Untitled drafts stay named by their creation date (the 2026-12-29 rule). Today `untitledDate` in `studio/src/format/date.ts` uses `publishedAt ?? createdAt`, which names a once-published draft by its first publication; this change fixes that (§5).

Facts from the code that shape the approach:

- The schema rejects a published post without `published_at` (`api/src/db/schema.test.ts`), so the date a row shows is never null.
- Unpublishing keeps `published_at` and sets `updated_at`, and publishing again keeps the first `published_at` (`postgres-store.ts`, `COALESCE(published_at, …)`). So "has a `published_at`" is not "is published": a draft can have one.
- A studio cursor's scope already includes the sort and order (`studioScope` in `studio-routes.ts`), so a cursor works only for the sort it was issued for.
- The studio takes its `Sort` type from the generated client and lists its sorts in `query.ts` with `satisfies Record<Sort, true>`.
- The table's columns are fixed width (`table-fixed`); today Title is the rest of 47.5 rem (Status 7.5, three dates of 7, menu 3).

## Shape brief (Impeccable)

1. **Job and audience:** the owner scanning their posts on a laptop or phone (Operate mode). They want each row's one useful date: when the public saw it, or for a draft when they last touched it.
2. **Outcome:** fewer columns, a wider title, one obvious default order (newest activity first) that mixes drafts and published posts.
3. **Direction:** an in-world refinement of the existing list; no new visual decisions. Mockups: `mockups/list.html` (rendered by `mockups/shoot.mjs`): `laptop-light.png`, `laptop-dark.png`, `laptop-light-title.png`, `phone-light.png`, `phone-dark.png`, `phone-sort-sheet-light.png`, `phone-row-sheet-dark.png`, `zoom-laptop-light.png`.
4. **Scope:** the Date column, the sort choices, the phone row's date and the phone sheet's exact dates. Toasts, dialogs, menus, tags, the theme and the hover style stay untouched.
5. **States and ranges:** published (with and without later edits), never-published draft, once-published draft, untitled posts; dates from "just now" to a full short date. The longest text is `Updated 59 minutes ago`.
6. **Interaction and layout:** a laptop row reads `3 days ago` for a published post (the Status badge already says Published) and `Updated 2 hours ago` for a draft, on one line; the exact time stays on hover and in the accessible text. Phone rows keep their two-line shape (`Draft · Updated 2 hours ago`). The phone sort sheet has four choices.
7. **Constraints:** theme tokens only, no new component, no new dependency. The Title column keeps at least 16 rem.

## Goals / Non-Goals

**Goals:**

- One sort expression, used for ordering, the cursor's value and the cursor condition, so they can't disagree.
- The studio offers exactly the sorts it shows, and the type system says so.

**Non-Goals:**

- Removing `updatedAt`, `createdAt` or `publishedAt` from the API.
- An index for the date sort.
- Redirecting retired sort links.

## Decisions

### 1. `date` becomes the API's default sort

The studio sends the API only the values that differ from its defaults ("Status filter and sort choices"), and its address leaves defaults out. If the API kept `updatedAt` as its default while the studio's default became `date`, the studio would have to send `sort=date` on every request, and the two defaults would be two facts to keep in step. The studio is the only client of `GET /studio/posts`, so changing the API's default is the smaller change.

Alternative: keep `updatedAt` as the API's default and have the studio always send `sort=date`. That keeps the API unchanged for a client that relies on the default, but there is no such client, and it would need the "send only non-defaults" rule bent for one parameter.

Consequence: a cursor issued for the old default has the scope `…:updatedAt:desc`, and a request without `sort` now has the scope `…:date:desc`, so the API answers 400 and the studio shows "This page link no longer works" with a First page link (existing behaviour, "Page links the API rejects"). That only affects a list opened before the deploy.

### 2. The sort expression tests `status`, never `published_at IS NULL`

```sql
CASE WHEN posts.status = 'published' THEN posts.published_at ELSE posts.updated_at END
```

Testing `published_at IS NOT NULL` would sort a once-published draft by its first publication instead of its last update, while the list shows its update. The spec's scenario "Unpublished draft sorts by its update" is built so that this mistake orders the two posts the other way round. The plan's mutation check swaps the condition and watches that test go red.

`studioSortColumns` maps each sort to an SQL expression rather than a column name, built from fixed fragments as today, so the request's text still never reaches the SQL. The `date` sort is not nullable, so it takes the plain cursor condition `(expr, id) < (after, id)` with none of the "null last" cases of `publishedAt` and `title`, and its cursor decodes as a time that may not be null (`decodeCursor` without `nullable`). `sortValueText` formats the same expression with six fractional digits, as for the other time sorts.

### 3. No index

The studio lists every post the owner wrote: hundreds, not hundreds of thousands. Postgres sorts that few rows in memory, and the existing `updatedAt` and `createdAt` sorts have no index either. An expression index on `(CASE … END DESC, id DESC)` can be added later without changing the API if the list ever grows; Postgres would only use it if the query's expression matches it exactly, which is one more reason to build the expression in one place.

### 4. The studio's own `Sort` type

`query.ts`'s `Sort` becomes `Extract<…the contract's sort…, 'date' | 'title'>` (the name stays, so its users don't change), and it lists `{ date: true, title: true } satisfies Record<Sort, true>`. If the contract drops `date` or `title`, the `Extract` yields fewer members and `npm run typecheck` fails, as it does today. Because `readListQuery` accepts only that `Sort`, the retired sorts become invalid links without any special case, which is what the owner chose.

### 5. One date per row, computed on the server

`postDate(post, sort)` in `studio/src/format/date.ts` becomes `shownDate(post)`: `{ label: null, iso: publishedAt }` for a published post, `{ label: 'Updated', iso: updatedAt }` for a draft. It no longer takes the sort, so a title sort can't change the date. `RowView` loses `created` and `sorted` and gets `date: { label, view }`, plus `published: { label: 'Published' | 'First published', view } | null` for the sheet. As today, every string is computed from one `now` on the server.

`untitledDate(post)` follows the same split: a published post's `publishedAt`, a draft's `createdAt`, whether or not it was ever published. So an untitled draft's name never moves when it is edited or unpublished, and a published post is named by the date the public sees. `postName` and the menu button's name use it, so messages, dialogs and row names agree. One consequence: publishing an untitled draft renames it from its creation date to today's date, and unpublishing an untitled post renames it back to its creation date. The toast names the post as it was when the owner chose the action ("Published the post from 1 December 2026"), which is the name they clicked.

The table and the phone row render the same `row.date`: the table as `Updated 2 hours ago` or `3 days ago`, the phone row as `Draft · Updated 2 hours ago` or `Published · 3 days ago`. The words around the date stay outside `<time>`, whose `dateTime` is the API's value.

### 6. The Date column is 11.5 rem, and the table threshold is 38 rem

Measured in the studio's font at the table's 14 px text (Chromium, `system-ui`): `Updated 59 minutes ago` is 160 px (10 rem), `Updated 28 Sept 2026` 150 px, and `59 minutes ago` 101 px. With the cell's 0.75 rem padding on each side, the column needs 11.5 rem (`w-46`), and the date never wraps (`whitespace-nowrap`), so the row keeps its one height.

The table then needs Title 16 + Status 7.5 + Date 11.5 + menu 3 = 38 rem. The `lg:` gate stays: below 1024 px the list is compact rows anyway. That makes the boundary hard to reach in a test: at 125% text 38 rem is 760 px, but a 1024 px window already leaves about 809 px of content (rail 95 + padding 120), and from 1280 px the status panel takes its share (about 765 px left), so no window between gives exactly 759 px. At 150% text 38 rem is 912 px, and the content column is the window minus 258 px (rail 114 + padding 144) until the panel appears at 1280 px, so 911 and 912 px are windows of about 1169 and 1170 px. The boundary test in `studio/e2e/text-size.test.ts` moves from 949/950 px at 125% to 911/912 px at 150%. At default text a 1024 px window now fits the table with room to spare. At 200% text it still shows the compact rows (38 rem is 1,216 px), as the mockup `zoom-laptop-light.png` shows.

**Revised after CI (2026-12-30): 12.5 rem, threshold 39 rem.** CI's Linux runner has no macOS font: `system-ui` falls back to DejaVu Sans, where the longest date is 173.5 px (260 px at 150% text), and "Longest date fits" failed at 278 > 276. An image of the runner (`mcr.microsoft.com/playwright:v1.66.1-noble` with `fonts-dejavu-core`) reproduced it. The Date column became 12.5 rem (`w-50`, 176 px of text), so the table needs Title 16 + Status 7.5 + Date 12.5 + menu 3 = 39 rem, 936 px at 150% text, and the boundary test moved to 935/936 px. A narrower right padding was tried first and couldn't help: an overflowing cell's `scrollWidth` counts the left padding and the text, not the right padding.

Alternative: two lines in a narrower column ("Updated" above the date). Rejected: published rows would then have one line and drafts two, and the column would read less evenly than one line per row.

### 7. The phone sort sheet has four choices

`Date, newest first` (button `Date ↓`), `Date, oldest first` (`Date ↑`), `Title, A to Z` (`Title A–Z`), `Title, Z to A` (`Title Z–A`), in that order. A header that isn't the current sort starts at newest first for Date and A to Z for Title, as today.

### 8. The spec catches up with the focus rule

`focusIsFree` in `post-list.tsx` already leaves focus where the owner moved it while an action waited, and `publish.test.ts` ("a result that arrives while another dialog is open leaves focus in that dialog") already tests it. The spec gains one sentence and the scenario that test checks; no code changes. Under TDD this needs no red run, because no production code changes; the plan proves the existing test can fail by removing the `focusIsFree` check, rebuilding and watching it go red.

### 9. The toolbar lines up (added at the owner's request during apply)

After seeing the evidence screenshots, the owner asked for three fixes and a wider search ("at least twice wider on desktop"). Mockups: `mockups/now-*.png` before, `mockups/fix-*.png` after.

- **The laptop search fills the toolbar row** instead of a fixed 22 rem: at least 44 rem without a tag filter (730 px at 1280, 714 at 1024). With a tag the field gives way to the chip rather than the chip wrapping, the owner's choice after the code review found a 704 px minimum pushed any slug longer than about 10 characters onto its own row. The chip doesn't shrink, is at most 16 rem wide (and never wider than the row), and cuts a long slug with an ellipsis, keeping the whole slug in its text and `title`. The field gives way only down to 20 rem; past that the chip wraps below it, which the full re-review found was needed at 200% text, where 16 rem is 512 px and squeezed the field to 50 px at 1024 px and pushed the page sideways at 1280 px.
- **The laptop chip takes the search field's 38 px height and 15 px text** (`text-control`), so the two read on one line; it was 32 px at 13 px, about 3 px off.
- **On a phone the chip has a row of its own.** Search and sort share the first row; before, the chip sat beside the search and pushed the sort button down.
- **A phone row's status sits on the text baseline.** The status was an `items-center` flex box whose first item is the dot, so its text sat 1.5 px below the date. It is now `items-baseline`, with the dot `self-center`.

### 10. The optimistic row changes its date with its status (owner's review, Important 1)

A publish or unpublish changes the row at once (`useOptimistic`). It used to change only the status, so while the API waited a published row read "Published · Updated 2 hours ago" and an unpublished one "Draft · 3 days ago", and an untitled post kept the name of its old status. The server now also builds each row's `toggled` view: everything that depends on the status (the date, the untitled name, the menu button's name, the sheet's lines, View on site), for the post as the API will leave it: publishing keeps a first publication date or sets one, and both actions set the update time (`toggledPost` in `rows.ts`, mirroring `postgres-store.ts`). The optimistic change swaps that view in whole.

Computed on the server, it keeps §8 of upgrade-studio-post-list: the client never formats a date. The trade-off is that "now" is the page's render time, so during the wait the exact time on hover is when the page loaded, not when the owner clicked; the relative text reads "just now" either way, and the list is read again as soon as the API answers. Alternative: format on the client at click time; rejected, as it would bring date formatting and the London time zone into the client bundle for a value shown for about a second.

## Risks / Trade-offs

- [A font wider than the measured one cuts `Updated 59 minutes ago`] → The owner uses one Mac; an e2e test checks the longest date is not cut at the narrowest table ("Longest date fits"), so a change in font or size shows up.
- [Old default cursors break once] → They only exist in an open tab across the deploy, and the studio already offers First page for them.
- [The studio's `Sort` hides an API sort the owner later wants back] → Adding it back is one entry in `query.ts` and one sort choice; the API keeps every sort.

## Migration Plan

No data migration. The API and the studio deploy together, as they do today (one host). Rollback is the previous commit; the API stays compatible with the old studio except for the default sort.
