## ADDED Requirements

### Requirement: Dates read relative, in London time
Each date SHALL show relative to the time of the request: "just now" under a minute or in the future, then "N minutes ago", "N hours ago" and "N days ago" (singular for 1) up to 7 days, then day, short month name and year (`27 Dec 2026`) in the `Europe/London` time zone, whatever time zone the server runs in. The `<time>` element's `dateTime` SHALL be the API's value unchanged.

#### Scenario: Winter time
- **WHEN** the page is requested at `2027-01-10T12:00:00Z` and a draft's `updatedAt` is `2026-12-27T23:30:00.000Z`
- **THEN** its date reads `Updated 27 Dec 2026`

#### Scenario: Summer time
- **WHEN** the page is requested at `2026-07-20T12:00:00Z` and a draft's `updatedAt` is `2026-06-30T23:30:00.000Z`
- **THEN** its date reads `Updated 1 Jul 2026`

#### Scenario: Hours ago
- **WHEN** a draft's `updatedAt` is three hours before the request
- **THEN** its date reads `Updated 3 hours ago`

#### Scenario: Days ago
- **WHEN** a post was published 6 days, 23 hours and 59 minutes before the request, and another exactly 7 days before
- **THEN** the first reads `6 days ago` and the second shows its day, month and year

#### Scenario: Clocks disagree
- **WHEN** a draft's `updatedAt` is a minute after the time of the request
- **THEN** its date reads `Updated just now`

### Requirement: Status filter and sort choices
All, Drafts and Published SHALL be links, the current one marked: in a status panel from 1280 CSS pixels, as tabs above the toolbar when narrower. Sorting SHALL use the table's headers, or without the table a sort button showing the current sort in short and opening four choices: Date newest or oldest first, Title A to Z or Z to A. Every choice SHALL keep the search and tag, start from the first page, and send the API only the values that differ from its defaults.

#### Scenario: Drafts, oldest first
- **WHEN** the owner, on a page opened with a cursor, follows Drafts, then the Date header
- **THEN** the API receives `status=draft` and `order=asc`, no `sort` and no `cursor`, and Drafts and the Date header are marked as current

#### Scenario: Keeps the tag
- **WHEN** the owner, on `/?tag=go&q=sea`, follows Drafts
- **THEN** the API receives `status=draft`, `tag=go` and `q=sea`

#### Scenario: Sort select on a phone
- **WHEN** the owner, 375 CSS pixels wide, presses the sort button and chooses "Title, Z to A"
- **THEN** the API receives `sort=title` and no `order` (`desc` is its default), the button reads "Title Z–A" and is named "Sort: Title, Z to A", and the sheet lists "Date, newest first", "Date, oldest first", "Title, A to Z" and "Title, Z to A", with "Title, Z to A" marked

#### Scenario: Default sort on a phone
- **WHEN** the list with no sort is shown 375 CSS pixels wide
- **THEN** the sort button reads "Date" with a down arrow and is named "Sort: Date, newest first"

#### Scenario: Status tabs between laptop widths
- **WHEN** the list is shown 1100 CSS pixels wide
- **THEN** the statuses are tabs above the toolbar, the table is shown, and there is no status panel

#### Scenario: Defaults
- **WHEN** the owner follows All on a list with no search, tag or sort
- **THEN** the API receives `GET /studio/posts` with no query parameters

#### Scenario: Unknown query parameter
- **WHEN** the owner opens `/?utm_source=x&status=draft`
- **THEN** the page shows the drafts, and the API receives `status=draft` and no `utm_source`

### Requirement: Each post shows one date
A published post's date SHALL be its publication date, shown with no label, also after later edits. A draft's date SHALL be its last update, labelled "Updated", also when it was once published. The list SHALL show this one date per post whatever the sort. It SHALL NOT show a post's creation date as a date of its own; only an untitled draft's name uses it ("Untitled posts stand out in the list").

#### Scenario: Dates in the table
- **WHEN** the table shows a draft updated two hours ago, and a post published three days ago and edited an hour ago
- **THEN** the draft's date reads `Updated 2 hours ago` and the published post's reads `3 days ago`

#### Scenario: Unpublished draft in the table
- **WHEN** the table shows a draft that was published on 14 Dec 2026 and unpublished on 21 Dec 2026, on 30 Dec 2026
- **THEN** its date reads `Updated 21 Dec 2026`

#### Scenario: While a publish or unpublish waits
- **WHEN** the owner publishes the draft "Plans", unpublishes "Hello" or publishes an untitled draft, and the API takes a while to answer
- **THEN** while the row is busy, "Plans" reads Published with `just now` and no label, "Hello" reads Draft with `Updated just now`, and the untitled post is named by today's date, as its menu button's name is

#### Scenario: Title sort keeps the shown date
- **WHEN** the table, sorted by title, shows a post published three days ago and updated an hour ago
- **THEN** its date reads `3 days ago`

#### Scenario: No creation date
- **WHEN** the list is shown in the table and as compact rows, with a titled draft created on 1 Dec 2026 and updated on 28 Dec 2026
- **THEN** no header or label names a creation date, and neither the row nor its sheet shows 1 Dec 2026

### Requirement: The laptop toolbar lines up
On a laptop the search field SHALL fill the toolbar row, at least 44 rem wide at default text without a tag filter. With one, the field SHALL give way to the tag chip down to 20 rem; the chip SHALL sit at the row's end at the field's height and text size, at most 16 rem wide and never wider than the row, cutting a long slug with an ellipsis. When both don't fit, the chip SHALL wrap below the field.

#### Scenario: Wide search on a laptop
- **WHEN** the table is shown 1024 or 1280 CSS pixels wide at default text, without a tag filter
- **THEN** the search field is at least 704 CSS pixels wide and ends where the toolbar row ends

#### Scenario: Tag chip beside the search on a laptop
- **WHEN** the list has a tag filter and is shown 1024 or 1280 CSS pixels wide
- **THEN** the search field runs up to the tag chip, which ends where the row ends and has the field's top, bottom and text size

#### Scenario: Long tag on a laptop
- **WHEN** the list is filtered by a 35-character tag slug and is shown 1024 or 1280 CSS pixels wide
- **THEN** the tag chip stays on the search field's row, is at most 256 CSS pixels wide, shows the slug cut with an ellipsis, and has the whole slug in its accessible text and on hover

#### Scenario: Long tag at 200% text
- **WHEN** the same list is shown 1024 or 1280 CSS pixels wide with text at 200%
- **THEN** the search field keeps room for its placeholder, the chip ends inside the content column, and the page doesn't scroll sideways

### Requirement: The phone toolbar and rows line up
On a phone the search field and sort button SHALL share a row, with the tag chip on a row of its own below them. In a phone row the status word and the date SHALL share one text baseline.

#### Scenario: Tag chip on its own row on a phone
- **WHEN** the list has a tag filter and is shown 375 CSS pixels wide
- **THEN** the search field and sort button have the same top, and the tag chip starts below both, at the search field's left edge

#### Scenario: Status and date on one baseline
- **WHEN** a phone row reads `Draft · Updated 2 hours ago`
- **THEN** "Draft" and "Updated 2 hours ago" share a text baseline, within half a CSS pixel

## MODIFIED Requirements

### Requirement: Untitled posts stand out in the list
A post without a title SHALL show as its title text a date as day, month name and year (`27 December 2026`) in the `Europe/London` time zone: a published post its publication date, a draft its creation date, also when it was once published. The text SHALL be in italics and the muted text colour, so it differs from a title by more than colour, and it SHALL be announced starting with "Untitled:". The post's slug SHALL follow it in muted text in the table, and in the post's sheet on a phone.

#### Scenario: Untitled draft
- **WHEN** the API lists a draft with `title` null, `publishedAt` null, `createdAt` `2026-12-27T23:30:00.000Z` and slug `sea-walk`, and a post titled "Hello"
- **THEN** the draft's title reads "27 December 2026" in italics and the muted colour, is announced as "Untitled: 27 December 2026", and in the table is followed by `sea-walk`
- **AND** "Hello" shows upright in the normal title colour, with no "Untitled:" and no slug

#### Scenario: Untitled post once published
- **WHEN** the API lists a published post with `title` null, `createdAt` on 1 January 2027 and `publishedAt` on 5 January 2027
- **THEN** its title reads "5 January 2027"

#### Scenario: Untitled draft once published
- **WHEN** the API lists a draft with `title` null, `createdAt` on 1 January 2027 and `publishedAt` on 5 January 2027 (published, then unpublished)
- **THEN** its title reads "1 January 2027", and its menu button is named "Actions for the post from 1 January 2027"

#### Scenario: Untitled post on a phone
- **WHEN** the owner, 375 CSS pixels wide, opens the sheet of the untitled post with slug `sea-walk`
- **THEN** the sheet shows "27 December 2026" and `sea-walk`

### Requirement: Links with bad values
When `status`, `tag`, `q`, `sort`, `order` or `cursor` in the page's address is given more than once, when `status` or `tag` has a value the API's contract doesn't allow, when `sort` is not `date` or `title` or `order` not `desc` or `asc`, or when `cursor` is longer than the API allows, the page SHALL say the link isn't valid, offer a link to all posts and SHALL NOT call the API. A single empty value SHALL count as not given. The cursor is opaque: its characters are left to the API.

#### Scenario: Unknown status
- **WHEN** the owner opens `/?status=archived`
- **THEN** the page says the link isn't valid, links to `/`, and the API receives no request

#### Scenario: Sort the studio no longer offers
- **WHEN** the owner opens `/?sort=createdAt`, `/?sort=updatedAt` or `/?sort=publishedAt`
- **THEN** the page says the link isn't valid, links to `/`, and the API receives no request

#### Scenario: Repeated parameter
- **WHEN** the owner opens `/?sort=date&sort=title` or `/?q=a&q=b`
- **THEN** the page says the link isn't valid, and the API receives no request

#### Scenario: Empty value
- **WHEN** the owner opens `/?status=&sort=`
- **THEN** the page shows the default list, and the API receives no `status` or `sort`

#### Scenario: Repeated with an empty value
- **WHEN** the owner opens `/?status=&status=draft`
- **THEN** the page says the link isn't valid, and the API receives no request

### Requirement: Table on a laptop, stacked rows on a phone
From 1024 CSS pixels wide, when the table fits the list's width ("The Title column keeps its width"), the list SHALL be a table with the columns Title (with the tags under it), Status and Date, and a menu button per row. Otherwise, each post SHALL be a compact row with its title (cut after two lines) or untitled date, its status in words with a coloured dot, its date, and the menu button.

#### Scenario: Laptop width
- **WHEN** the list is shown 1024 or 1280 CSS pixels wide at default text size
- **THEN** it is a table whose header cells are Title, Status and Date, with one row per post, and the page doesn't scroll sideways

#### Scenario: Title keeps its width
- **WHEN** the table is shown 1024 CSS pixels wide at default text size
- **THEN** the Title column is at least 256 CSS pixels wide

#### Scenario: Phone row
- **WHEN** the list is shown 375 CSS pixels wide
- **THEN** a draft updated two hours ago reads `Draft · Updated 2 hours ago` and a post published three days ago reads `Published · 3 days ago`, with no tags and no slug, and the page has no table

#### Scenario: Phone row sorted by title
- **WHEN** the list sorted by title is shown 375 CSS pixels wide
- **THEN** a post published three days ago and updated three hours ago reads `Published · 3 days ago`

#### Scenario: Larger text gets the compact rows
- **WHEN** the list is shown 1024 CSS pixels wide with text at 200%
- **THEN** the page has no table, each post is a compact row whose title is visible, and the sort button is shown

### Requirement: Exact dates are available everywhere
Every relative or short date SHALL carry its exact date and 24-hour time in `Europe/London` (`28 Dec 2026, 14:05`) in its accessible text. In the table it SHALL also show on hover. On a phone the post's sheet SHALL show the exact publication date, as "Published" for a published post and "First published" for a draft that was once published, then the exact update date; a draft never published SHALL have no publication line.

#### Scenario: Winter time exact
- **WHEN** a draft's `updatedAt` is `2026-12-27T23:30:00.000Z`
- **THEN** its date's accessible text includes `27 Dec 2026, 23:30`, and hovering it in the table shows the same

#### Scenario: Summer time exact
- **WHEN** a draft's `updatedAt` is `2026-06-30T23:30:00.000Z`
- **THEN** its date's accessible text includes `1 Jul 2026, 00:30`

#### Scenario: Exact dates on a phone
- **WHEN** the owner, 375 CSS pixels wide, opens the sheet of a published post published at `2026-12-20T09:00:00.000Z` and updated at `2026-12-28T11:05:00.000Z`
- **THEN** the sheet shows `Published 20 Dec 2026, 09:00` and `Updated 28 Dec 2026, 11:05`, and no created date

#### Scenario: Once-published draft on a phone
- **WHEN** the owner, 375 CSS pixels wide, opens the sheet of a draft published at `2026-12-14T08:30:00.000Z` and unpublished at `2026-12-21T10:12:00.000Z`
- **THEN** the sheet shows `First published 14 Dec 2026, 08:30` and `Updated 21 Dec 2026, 10:12`

#### Scenario: Never-published draft on a phone
- **WHEN** the owner, 375 CSS pixels wide, opens the sheet of a draft never published
- **THEN** the sheet shows its update date, and no publication line and no "Not published"

### Requirement: Sortable column headers
The Title and Date headers SHALL contain a link that sorts by their column, and the sorted header cell (`th`) SHALL carry `aria-sort` with its order. Following the sorted header SHALL reverse the order; another header SHALL start A to Z for Title and newest first for Date. The Status header SHALL NOT sort.

#### Scenario: Sort by title
- **WHEN** the owner follows the Title header on the default list
- **THEN** the API receives `sort=title` and `order=asc`, the Title `th` has `aria-sort="ascending"`, the Date column is still shown, and no other `th` has `aria-sort`

#### Scenario: Reverse the current sort
- **WHEN** the owner, on the default list, follows the Date header
- **THEN** the API receives `order=asc` and no `sort`, and the Date `th` has `aria-sort="ascending"`

#### Scenario: Back to date from title
- **WHEN** the owner, on the list sorted by title, follows the Date header
- **THEN** the address has no `sort` and no `order`, and the Date `th` has `aria-sort="descending"`

#### Scenario: Status doesn't sort
- **WHEN** the table is shown
- **THEN** the Status header contains no link and has no `aria-sort`

### Requirement: Row actions show progress and keep focus
A waiting row SHALL be marked busy with its menu button disabled; other rows stay usable. After a delete, focus SHALL move to the next row's menu button, else the new last row's, else the "Posts" heading. After a publish, unpublish or failure, focus SHALL return to the row's menu button, or the heading when the row is no longer shown. When the owner moved focus elsewhere on the page while the action waited, its result SHALL leave focus where it is.

#### Scenario: Row busy
- **WHEN** the owner chooses Publish for "Plans" and the API takes two seconds to answer
- **THEN** during that time the row has `aria-busy="true"`, its menu button is disabled, and another row's menu still opens

#### Scenario: Focus after a delete
- **WHEN** the owner deletes the first of two rows
- **THEN** focus is on the remaining row's menu button

#### Scenario: Focus after a failure
- **WHEN** deleting "Hello" fails
- **THEN** the "Hello" row is back and focus is on its menu button

#### Scenario: Focus after deleting the last row
- **WHEN** the owner deletes the last of three rows
- **THEN** focus is on the menu button of the row that is now last

#### Scenario: Focus when the list empties
- **WHEN** the owner, on the Published list holding only "Hello", unpublishes or deletes it
- **THEN** the page says no posts match the filters, the success message is shown and announced, and focus is on the "Posts" heading

#### Scenario: Focus after a publish
- **WHEN** the owner publishes "Plans" on the list of all posts
- **THEN** focus is back on the "Plans" row's menu button

#### Scenario: Focus moved while waiting
- **WHEN** the owner publishes "Plans", and while the API waits chooses Unpublish for "Hello", and then the publish succeeds
- **THEN** the success message is shown, and the "Hello" dialog is still open with focus on its Cancel button

### Requirement: The Title column keeps its width
The table's Title column SHALL be at least 16 rem wide (256 CSS pixels at default text). When the list's content column can't fit the table with that Title column at the current text size, the list SHALL show the compact rows instead.

#### Scenario: Narrowest table
- **WHEN** with text at 150% and a window between 1024 and 1280 CSS pixels, the list's content column is 1 CSS pixel narrower than the table needs (38 rem, 912 CSS pixels at that size), and then exactly as wide
- **THEN** first the list shows the compact rows, and then the table with a Title column of at least 16 rem (384 CSS pixels at that size)

#### Scenario: Longest date fits
- **WHEN** the narrowest table shows a draft updated 59 minutes ago
- **THEN** `Updated 59 minutes ago` shows on one line without being cut

### Requirement: Table rows have one height
In the table every row SHALL have the same height. Its first line SHALL be the title, or an untitled post's date and slug, on one line, cut with an ellipsis when it doesn't fit; its second line SHALL show up to three tag links and, for more, a "+N" button that opens the remaining tag links. A post without tags SHALL have no second line, and its title SHALL be centred on the row, in line with the other columns. A cut title SHALL keep its full text in the accessible name and show it on hover.

#### Scenario: Long title
- **WHEN** a post's title is 200 characters and the table is 1024 CSS pixels wide
- **THEN** its title shows on one line ending with an ellipsis, its accessible text is the whole title, and hovering it shows the whole title

#### Scenario: Many tags
- **WHEN** a post has five tags and the owner presses its "+2" button, named "2 more tags"
- **THEN** a popup lists the other two as links, and following one filters the list by that tag

#### Scenario: Same height
- **WHEN** the table shows a post with a long title and five tags, a post with no tags, and an untitled post
- **THEN** the three rows are the same height

#### Scenario: No tags
- **WHEN** the table shows a post without tags
- **THEN** its title is centred on the row, in line with its status and date

## REMOVED Requirements

### Requirement: Dates show London date and time
**Reason**: Replaced by "Dates read relative, in London time". The rules are the same, except that "Not published" goes: every row now has a date (a published post's publication, a draft's update), and its scenarios name the dates the list now shows.
**Migration**: None for users. Tests that check "Not published" or the Updated, Created and Published columns move to the new requirement's scenarios.

### Requirement: Status filter and sort
**Reason**: Replaced by "Status filter and sort choices": the same status links and rules, with four sort choices (Date and Title) instead of eight. Its scenario "Drafts, oldest created first" names a sort the studio no longer offers.
**Migration**: None for users. `sort=createdAt`, `sort=updatedAt` and `sort=publishedAt` in the address now get the "link isn't valid" message ("Links with bad values").
