# studio-site Specification

## Purpose

What the owner sees in the studio app: where it listens, the list of every post with its paging, filters and sorting, its messages for bad links and empty lists, and its 404 and error pages. All data comes from the API's studio routes.

## Requirements

### Requirement: The studio listens only on this machine
The studio's development and production commands SHALL listen on `127.0.0.1` only, on port 3002 unless `PORT` names another. The separate Wi-Fi command SHALL serve the production build, never the development server, on every IPv4 and IPv6 address of the machine over HTTPS only, with the certificate and key from the repo's ignored `certs/` folder, and SHALL refuse to start without them.

#### Scenario: Started from the repo
- **WHEN** the owner runs the studio's development or production command without `PORT`
- **THEN** it answers at `http://127.0.0.1:3002`

#### Scenario: Reached from another address
- **WHEN** a client connects to the studio's port on any of the machine's addresses other than `127.0.0.1`, while the development or production command runs
- **THEN** the connection is refused

#### Scenario: Wi-Fi command
- **WHEN** the owner runs the Wi-Fi command with the certificate files in place and `STUDIO_HOST=MacBook-Pro.local`
- **THEN** a phone on the same network opens `https://MacBook-Pro.local:3002`, over IPv4 or IPv6, and gets the sign-in page, plain `http://` on that port gets no page, and development endpoints such as `/__nextjs_launch-editor` don't exist

#### Scenario: No certificate
- **WHEN** the owner runs the Wi-Fi command without the certificate files
- **THEN** it exits with a message naming the missing files and how to make them, and nothing listens

### Requirement: Tag filter
Each tag name shown in the list SHALL be a link to the list filtered by that tag's slug, keeping the status, search, sort and order and starting from the first page. While a tag filter is active, the toolbar SHALL name the tag's slug and offer a control that removes it, keeping the other choices.

#### Scenario: Follow a tag
- **WHEN** the owner, on a list of drafts searched for "sea", follows the tag "Go" on a post
- **THEN** the API receives `status=draft`, `q=sea` and `tag=go`, and the toolbar names `go` with a control to remove it

#### Scenario: Remove the tag
- **WHEN** the owner removes the tag
- **THEN** the API receives `status=draft` and `q=sea`, and no `tag`

#### Scenario: Tag no post carries
- **WHEN** the owner opens `/?tag=unused` and the API returns no posts
- **THEN** the page says no posts match the filters, names `unused` and offers the control that removes it

### Requirement: The list pages forward
When the API's `nextCursor` is not null, the list SHALL end with a "Next page" link that carries the cursor, URL-encoded, and the current status, tag, search, sort and order. A page opened with a cursor SHALL also have a "First page" link with the same choices and no cursor. On the last page there SHALL be no "Next page" link.

#### Scenario: Next page with filters
- **WHEN** the first page of drafts searched for "sea" and sorted by title has a `nextCursor` and the owner follows "Next page"
- **THEN** the API receives that cursor with `status=draft`, `q=sea` and `sort=title`, and the page shows the next posts and a "First page" link

#### Scenario: Last page
- **WHEN** the API returns `nextCursor: null`
- **THEN** the page has no "Next page" link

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

### Requirement: Page links the API rejects
When the API answers 400 to a request with a cursor, the page SHALL say the page link no longer works and offer a "First page" link with the same status, tag, search, sort and order. A 400 to a request without a cursor SHALL get the error page.

#### Scenario: Cursor from another query
- **WHEN** the owner opens `/?status=draft&q=sea&cursor=stale` and the API answers 400
- **THEN** the page says the page link no longer works and links to `/?status=draft&q=sea`

### Requirement: Empty lists
On a first page with no filter, no search and no posts, the list SHALL say there are no posts yet. On a first page with a status or tag filter and no search that matches no post, it SHALL say no posts match the filters and offer a link to all posts. On an empty page opened with a cursor, it SHALL say there are no more posts and offer the "First page" link.

#### Scenario: No posts
- **WHEN** the API returns no posts for `GET /studio/posts`
- **THEN** `/` says there are no posts yet, with no "Next page" link

#### Scenario: No match
- **WHEN** the API returns no posts for `status=published`
- **THEN** the page says no posts match the filters and links to `/`

#### Scenario: Empty later page
- **WHEN** the owner opens a page with a cursor and the API returns no posts and `nextCursor: null` (the posts after the previous page were deleted)
- **THEN** the page says there are no more posts and has a "First page" link

### Requirement: The list is always current
Every load of the list SHALL request the API anew, and so SHALL every successful row action and every successful save or publication change in the editor, for both the list and the counts. The studio SHALL NOT serve an earlier answer, and going Back after a row action or a save SHALL NOT show the list from before it.

#### Scenario: Two loads
- **WHEN** the owner loads `/` twice
- **THEN** the API receives two list requests and two count requests

#### Scenario: Back after a delete
- **WHEN** the owner deletes "Hello", follows a tag, then goes Back
- **THEN** the list doesn't show "Hello"

#### Scenario: Back after a save
- **WHEN** the owner follows "Plans" from the list, changes its title to "Plans for 2027", saves, then goes Back
- **THEN** the list shows "Plans for 2027" and not "Plans"

#### Scenario: Back after publishing in the editor
- **WHEN** the owner follows the draft "Plans" from the Drafts list, publishes it in the editor, then goes Back
- **THEN** the Drafts list doesn't show "Plans", and its count is one lower

#### Scenario: API unreachable
- **WHEN** the API can't be reached or doesn't answer within 8 seconds
- **THEN** `/` responds 500 with the error page

### Requirement: Response headers
Every studio response SHALL send `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and `X-Frame-Options: DENY`, and no `X-Powered-By`.

#### Scenario: List page headers
- **WHEN** a client fetches `/`
- **THEN** the response has `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY` and no `X-Powered-By`

#### Scenario: 404 page headers
- **WHEN** a client fetches an address the studio doesn't have
- **THEN** the 404 response has the same headers

### Requirement: Only local host names are served
The studio SHALL answer a request only when its `Host`, with any port removed and lower-cased, is exactly `127.0.0.1`, `localhost` or the name in `STUDIO_HOST`. Any other `Host` SHALL get status 421 with a short plain-text body and SHALL NOT reach a page or the API, so a web page in the owner's browser can't read the studio by pointing its own domain at the studio's address (DNS rebinding).

#### Scenario: Local host name
- **WHEN** a client sends `GET /` with `Host: 127.0.0.1:3002` or `Host: localhost:3002`
- **THEN** the studio answers as usual

#### Scenario: Configured host name
- **WHEN** `STUDIO_HOST` is `MacBook-Pro.local` and a client sends `GET /sign-in` with `Host: macbook-pro.local:3002`, `Host: MacBook-Pro.local:3002` or `Host: LOCALHOST:3002`
- **THEN** the studio answers as usual

#### Scenario: Other host name
- **WHEN** a client connected to 127.0.0.1 sends `GET /` with `Host: evil.example:3002`
- **THEN** the studio responds 421, and the API receives no request

#### Scenario: Names that only contain a local name
- **WHEN** a client sends `Host: localhost.evil.example`, `127.0.0.1.evil.example` or `macbook-pro.local.evil.example`
- **THEN** the studio responds 421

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

### Requirement: The list fits a phone
At 375 CSS pixels wide the page SHALL NOT scroll sideways and SHALL show every post's title (cut after two lines) or untitled date, its status, its date and its menu button. Every link, button and field SHALL have an interactive area at least 44 by 44 CSS pixels at that width, in the list and in its sheets.

#### Scenario: Phone width
- **WHEN** the list with a long title, an untitled post with a 100-character slug and several tags is shown 375 CSS pixels wide
- **THEN** the page is no wider than the screen, and each post's title (at most two lines) or date, status, date and menu button are visible

#### Scenario: Touch targets
- **WHEN** the list is shown 375 CSS pixels wide with a tag filter active and a next page, and a post's sheet and the sort sheet are opened
- **THEN** the status tabs, search field, sort button, tag chip's remove control, row menu buttons, paging links, sort choices, the sheet's tag links and its actions each have an interactive area at least 44 by 44 CSS pixels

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

### Requirement: Search values in the address
A `q` in the page's address of only whitespace SHALL count as not given. A `q` over 100 characters, counted by code point as the API counts them, or containing the NUL character SHALL get the message that the link isn't valid, without an API request.

#### Scenario: Blank search
- **WHEN** the owner opens `/?q=%20%20` or `/?q=%09`
- **THEN** the page shows the default list, and the API receives no `q`

#### Scenario: Search too long
- **WHEN** the owner opens the list with a `q` of 101 letters, and then with one of 51 emoji (102 UTF-16 units, 51 code points)
- **THEN** the first says the link isn't valid with no API request, and the second shows the list for that search

#### Scenario: NUL in the search
- **WHEN** the owner opens `/?q=a%00b`
- **THEN** the page says the link isn't valid, and the API receives no request

### Requirement: Search the list
The toolbar SHALL have a labelled search field showing the current `q`, accepting at most 100 characters. Typing SHALL update the list and the address after a short pause, with `q` trimmed, from the first page, keeping the status, tag, sort and order, and without adding a history entry per keystroke. Enter SHALL search at once. The field SHALL keep its focus and caret while the list updates, and SHALL follow the address on Back and Forward.

#### Scenario: Type a search
- **WHEN** the owner, on a list of drafts sorted by title, types " sea walk "
- **THEN** after the pause the address and the API request carry `q=sea walk` with `status=draft` and `sort=title`, and no `cursor`, and the field still has focus with the caret at the end

#### Scenario: Rapid typing
- **WHEN** the owner types "sea" one key at a time without pausing
- **THEN** the API receives one list request for `q=sea` and none for `q=s` or `q=se`

#### Scenario: Clear the search
- **WHEN** the owner empties the search field, or leaves only spaces in it
- **THEN** the API receives no `q`

#### Scenario: Back and Forward
- **WHEN** the owner searches for "sea", then follows Drafts, then goes Back and Forward
- **THEN** the field shows "sea" on both pages

#### Scenario: Navigation during the pause
- **WHEN** the owner types "sea" and follows Drafts before the pause ends
- **THEN** the page shows the drafts with no `q` change made by the pending search afterwards

### Requirement: No results names the search
On a first page with a search that matches no post, the list SHALL say no posts match the search, quoting it, and offer a control that clears the search, keeping the status and tag.

#### Scenario: No match for a search
- **WHEN** the owner searches for "sea walk" on the drafts and the API returns no posts
- **THEN** the page says `No posts match "sea walk".`, and clearing the search shows the drafts without `q`

### Requirement: Status counts follow the search
Beside All, Drafts and Published the page SHALL show how many posts each has, from `GET /studio/posts/counts` with the current `tag` and `q`; All SHALL be drafts plus published. If the counts request fails, the page SHALL get the error page, as for the list.

#### Scenario: Counts for a search
- **WHEN** the owner searches for "kyiv" and the API counts 1 draft and 2 published posts for it
- **THEN** the page shows All 3, Drafts 1 and Published 2, and the counts request carried `q=kyiv`

#### Scenario: Counts ignore the status
- **WHEN** the owner is on `/?status=draft&tag=go`
- **THEN** the counts request carries `tag=go` and no `status`

#### Scenario: Counts fail
- **WHEN** the API answers `GET /studio/posts/counts` with 500
- **THEN** `/` responds 500 with the error page

### Requirement: Row menu
Each post SHALL have a menu button named after the post ("Actions for Hello", or for an untitled post "Actions for the post from 27 December 2026"). It SHALL offer View on site (published posts only), Publish or Unpublish, and Delete, and work with keyboard and pointer. In the table it opens beside the button; in the compact rows, as a bottom sheet that first shows the post's title (and slug when untitled), status, exact dates and tag links.

#### Scenario: Menu of a draft
- **WHEN** the owner opens the menu of a draft
- **THEN** it offers Publish and Delete, and no View on site or Unpublish

#### Scenario: Menu of a published post
- **WHEN** the owner opens the menu of a published post with the keyboard
- **THEN** it offers View on site, Unpublish and Delete, and Escape closes it with focus back on the button

#### Scenario: Menu on a phone
- **WHEN** the owner, 375 CSS pixels wide, opens the menu of "Hello" tagged "Go"
- **THEN** a sheet from the bottom shows "Hello", its status, its exact dates, a "Go" tag link and the actions, and following "Go" shows the list filtered by `tag=go`

#### Scenario: Compact rows on a laptop
- **WHEN** the owner, 1024 CSS pixels wide with text at 200%, opens a post's menu
- **THEN** it opens as the bottom sheet

### Requirement: View on site
View on site SHALL open the post on the public site, at `SITE_URL` followed by `/posts/{slug}`, in a new tab. When `SITE_URL` isn't set, the menu SHALL leave the item out.

#### Scenario: Published post
- **WHEN** `SITE_URL` is `http://127.0.0.1:3001` and the owner chooses View on site for the post with slug `hello`
- **THEN** a new tab opens `http://127.0.0.1:3001/posts/hello`

#### Scenario: No site address
- **WHEN** `SITE_URL` isn't set
- **THEN** no menu offers View on site

### Requirement: Publish and unpublish from the list
Choosing Publish or Unpublish SHALL first ask, as "Publish and unpublish ask first" says. Confirming SHALL change the row's status at once and call the API's publication route for that post. When the API confirms, the list and the counts SHALL be read again and the change shown and announced as in "Row action feedback". A 404 SHALL count as done for Unpublish. For Publish, a 404 SHALL read the list and counts again and say the post no longer exists.

#### Scenario: Publish a draft
- **WHEN** the owner chooses Publish for the draft "Plans" and confirms
- **THEN** the row shows "Published" before the API answers, the API receives `PUT /studio/posts/{id}/publication`, then the list and counts are requested again and `Published "Plans".` is shown and announced

#### Scenario: Publish fails
- **WHEN** the owner confirms publishing "Plans" and the API answers 500
- **THEN** the row shows "Draft" again and an error naming "Plans" is shown

#### Scenario: Publish a deleted post
- **WHEN** the owner confirms publishing "Plans" and the API answers 404
- **THEN** the list and counts are requested again, "Plans" is gone from the list, and `"Plans" no longer exists.` is shown

### Requirement: Delete from the list after confirmation
Choosing Delete SHALL open a dialog titled with the post's name (`Delete "Hello"?`, or `Delete the post from 27 December 2026?` for an untitled post) that says it can't be undone, with Cancel focused and a Delete button. Confirming SHALL remove the row at once and call `DELETE /studio/posts/{id}`; when the API confirms, or answers 404, the list and the counts SHALL be read again and the deletion shown and announced. Cancel or Escape SHALL close the dialog and change nothing.

#### Scenario: Delete a post
- **WHEN** the owner chooses Delete for "Hello" and confirms
- **THEN** the row disappears before the API answers, the API receives `DELETE /studio/posts/{id}`, then the list and counts are requested again and `Deleted "Hello".` is shown and announced

#### Scenario: Cancel
- **WHEN** the owner chooses Delete for "Hello" and presses Cancel or Escape
- **THEN** the dialog closes, focus returns to the row's menu button, the row stays, and the API receives no delete

#### Scenario: Delete fails
- **WHEN** the owner confirms deleting "Hello" and the API answers 500 or can't be reached
- **THEN** the row comes back and the page shows an error naming "Hello"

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

### Requirement: Row action feedback
Every row action's result SHALL show as a toast, as "Toasts stay out of the way" says. A success (`Published "Plans".`) SHALL go after five seconds. A failure other than an ended session (see studio-sign-in) naming the post and the action (`Couldn't delete "Hello". Try again.`, or `Couldn't delete the post from 27 December 2026. Try again.`) SHALL stay until dismissed or replaced by a later result for the same post. It SHALL NOT show anything from the API's error.

#### Scenario: Success stays visible
- **WHEN** the owner, on the Drafts list, publishes "Plans"
- **THEN** "Plans" leaves the list, a toast reads `Published "Plans".` and is announced politely, and it is gone after five seconds

#### Scenario: Failure stays until dismissed
- **WHEN** deleting "Hello" fails
- **THEN** a toast reading `Couldn't delete "Hello". Try again.` is announced urgently, is still shown after ten seconds, focus stays where the action left it, and its Dismiss button removes it

#### Scenario: A later result replaces the failure
- **WHEN** publishing "Plans" fails and the owner then publishes "Plans" again successfully
- **THEN** only `Published "Plans".` is shown, and no toast still names the failure

#### Scenario: A replaced result shows as the newest
- **WHEN** failures for "Plans", "Hello" and "Notes" and then "Ideas" are shown, so the "Plans" failure is hidden, and the owner then publishes "Plans" successfully
- **THEN** `Published "Plans".` is visible as the newest toast, at the bottom, and no toast names the "Plans" failure

#### Scenario: Error details stay hidden
- **WHEN** a delete fails and the API's problem has a `detail`
- **THEN** the toast names the post and the action and doesn't contain that `detail`

#### Scenario: Untitled post fails
- **WHEN** unpublishing the untitled post from 27 December 2026 fails
- **THEN** the toast reads `Couldn't unpublish the post from 27 December 2026. Try again.`

#### Scenario: Session ended
- **WHEN** publishing "Plans" from the list gets 401
- **THEN** "Plans" comes back, and the toast reads "You're signed out. Sign in, then try again.", not `Couldn't publish "Plans". Try again.`

### Requirement: Studio navigation
At 1024 CSS pixels and wider, every studio page except the sign-in pages SHALL show the studio's sections as links in a vertical rail at the left edge, each with an icon and a label, the current one marked; the studio's mark at its top SHALL NOT be a link, and the Account menu's button, labelled "Account", SHALL be at its foot, outside the section navigation. The only section is Posts (`/` and the editor), so narrower screens SHALL show no section navigation.

#### Scenario: Rail on a laptop
- **WHEN** `/` is shown 1280 CSS pixels wide
- **THEN** a navigation landmark at the left holds a "Posts" link to `/` with an icon, marked with `aria-current="page"`, and no other link, and the "Account" button is at the bottom of the rail

#### Scenario: Rail in the editor
- **WHEN** `/posts/new` or `/posts/{id}` is shown 1280 CSS pixels wide
- **THEN** the rail's "Posts" link is marked as the current section with `aria-current="true"` and its orange tile, not with `aria-current="page"`

#### Scenario: Navigation on the 404 page
- **WHEN** the owner opens an address the studio doesn't have, 1280 CSS pixels wide
- **THEN** the 404 page shows the same rail, with no section marked as current

#### Scenario: No rail on the sign-in pages
- **WHEN** `/sign-in` is shown 1280 CSS pixels wide
- **THEN** the page has no rail, no section navigation and no Account button

#### Scenario: No navigation bar on a phone
- **WHEN** `/` is shown 375 CSS pixels wide
- **THEN** the page has no section navigation, the "Posts" heading is at the top, and the only controls beside it are the New post button and the Account button, at the end of its row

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

### Requirement: The theme choice is kept in a cookie
Picking Light or Dark SHALL set the cookie `theme` to `light` or `dark`, for the whole studio (`Path=/`), for one year, with `SameSite=Lax`. Picking System SHALL delete the cookie. The cookie SHALL be marked `Secure` when the studio is served over HTTPS.

#### Scenario: Light is remembered
- **WHEN** the owner picks Light and reloads the page
- **THEN** the cookie `theme` is `light` with path `/` and expires in one year, and the reloaded page is light with Light checked in the Account menu

#### Scenario: System deletes the cookie
- **WHEN** the owner had picked Dark and then picks System
- **THEN** the studio has no `theme` cookie, and the page follows the system setting

### Requirement: The first response renders the chosen theme
The studio SHALL render every page in the theme its `theme` cookie names, with native controls and scrollbars in the same scheme. The list, 404 and sign-in pages SHALL carry it in their HTML, so the first paint has the right colours whether or not scripts run; the error page, which its script draws, SHALL show it once drawn. A missing cookie, or any value other than `light` or `dark`, SHALL count as System.

#### Scenario: Dark from the first byte
- **WHEN** a browser with JavaScript turned off and a light system setting loads `/` with the cookie `theme=dark`
- **THEN** the page has the dark colours and its `color-scheme` is `dark`

#### Scenario: Light against a dark system
- **WHEN** a browser with a dark system setting loads `/` with the cookie `theme=light`
- **THEN** the page, its menus and its dialogs have the light colours and its `color-scheme` is `light`

#### Scenario: 404 page in the chosen theme
- **WHEN** a browser with a light system setting loads an address the studio doesn't have, with the cookie `theme=dark`
- **THEN** the 404 page has the dark colours

#### Scenario: Sign-in page in the chosen theme
- **WHEN** a browser with a light system setting and no session loads `/sign-in` with the cookie `theme=dark`
- **THEN** the sign-in page has the dark colours

#### Scenario: Error page in the chosen theme
- **WHEN** a browser with a light system setting loads `/` with the cookie `theme=dark` while the API can't be reached
- **THEN** the error page has the dark colours

#### Scenario: Unknown cookie value
- **WHEN** a browser with a dark system setting loads `/` with the cookie `theme=blue`
- **THEN** the page has the dark colours, System is checked in the Account menu, and `color-scheme` is `light dark`

### Requirement: System follows the system setting while the page is open
While System is chosen, a change to the system's light or dark setting SHALL switch an open page at once, without a reload. While Light or Dark is chosen, the system setting SHALL have no effect.

#### Scenario: System setting changes
- **WHEN** System is chosen and the system setting changes from light to dark while `/` is open
- **THEN** the page turns dark without a reload

#### Scenario: A chosen theme ignores the system
- **WHEN** Light is chosen and the system setting changes from light to dark while `/` is open
- **THEN** the page stays light

### Requirement: Toasts stay out of the way
Toasts SHALL show at the bottom right from 1024 CSS pixels and along the bottom edge narrower, above the safe area, newest at the bottom and at most three visible. They SHALL be announced, a failure urgently, and never take focus. A countdown SHALL pause while the toasts are hovered or focused and resume with the time it had left. Showing or removing a toast SHALL NOT move anything on the page.

#### Scenario: Where toasts show
- **WHEN** a toast shows 1280 CSS pixels wide, and again 375 CSS pixels wide
- **THEN** at 1280 its right and bottom edges are 24 CSS pixels from the window's, and at 375 it spans the width less 16 CSS pixels on each side, and its bottom is 16 CSS pixels plus the bottom safe-area inset above the window's bottom

#### Scenario: Phone with a home indicator
- **WHEN** a toast shows 375 CSS pixels wide on a screen whose bottom safe-area inset is 34 CSS pixels
- **THEN** its bottom edge is 50 CSS pixels above the window's bottom, and its Dismiss button is at least 44 by 44 CSS pixels

#### Scenario: The list doesn't move
- **WHEN** a toast appears and when it goes
- **THEN** the table's header stays at the same place on the page

#### Scenario: Paused while hovered
- **WHEN** the owner puts the pointer on a success toast as it appears, keeps it there for eight seconds and moves it away
- **THEN** the toast is still shown at the end of the eight seconds, is still shown 4.9 seconds after the pointer left, and is gone 5 seconds after

#### Scenario: Paused while focused
- **WHEN** the owner moves focus into the toasts (F6) as a success toast appears, keeps it there for eight seconds and moves it out
- **THEN** the toast is still shown at the end of the eight seconds, is still shown 4.9 seconds after focus left, and is gone 5 seconds after

#### Scenario: A fourth toast
- **WHEN** four failures are shown, one after another
- **THEN** the three newest are visible, the oldest is hidden and inert, and dismissing one of the three shows it again

### Requirement: The Title column keeps its width
The table's Title column SHALL be at least 16 rem wide (256 CSS pixels at default text). When the list's content column can't fit the table with that Title column at the current text size, the list SHALL show the compact rows instead.

#### Scenario: Narrowest table
- **WHEN** with text at 150% and a window between 1024 and 1280 CSS pixels, the list's content column is 1 CSS pixel narrower than the table needs (39 rem, 936 CSS pixels at that size), and then exactly as wide
- **THEN** first the list shows the compact rows, and then the table with a Title column of at least 16 rem (384 CSS pixels at that size)

#### Scenario: Longest date fits
- **WHEN** the narrowest table shows a draft updated 59 minutes ago
- **THEN** `Updated 59 minutes ago` shows on one line without being cut

### Requirement: Publish and unpublish ask first
Choosing Publish SHALL open a dialog titled with the post's name (`Publish "Plans"?`) that says "It will appear on the public site.". Unpublish SHALL open `Unpublish "Hello"?` saying "It will leave the public site. You can publish it again later.". The confirm button SHALL be labelled Publish or Unpublish, and Cancel SHALL be focused, as for Delete. Until confirmed, nothing changes. Cancel or Escape SHALL close the dialog with focus back on the row's menu button.

#### Scenario: Publish asks
- **WHEN** the owner chooses Publish for the draft "Plans"
- **THEN** a dialog titled `Publish "Plans"?` says "It will appear on the public site.", its buttons are "Cancel", focused, and "Publish", the row still shows "Draft", and the API has received no publication request

#### Scenario: Unpublish asks
- **WHEN** the owner chooses Unpublish for "Hello"
- **THEN** a dialog titled `Unpublish "Hello"?` says "It will leave the public site. You can publish it again later.", Cancel is focused, and the other button is "Unpublish"

#### Scenario: Untitled post
- **WHEN** the owner chooses Publish for the untitled post from 27 December 2026
- **THEN** the dialog is titled `Publish the post from 27 December 2026?`

#### Scenario: Cancel
- **WHEN** the owner chooses Unpublish for "Hello" and presses Cancel or Escape
- **THEN** the dialog closes, focus is on the "Hello" row's menu button, the row still shows "Published", and the API has received no publication request

### Requirement: Table header and hovered rows
The table's header cells SHALL have no fill: muted labels, the sorted one in the text colour, over one hairline. Table rows SHALL have no dividers. The row under the pointer SHALL take the muted fill with rounded ends, and a hovered first row SHALL NOT touch the header's hairline.

#### Scenario: Header without a band
- **WHEN** the table is shown, in light and in dark
- **THEN** its header cells have a transparent background, the unsorted labels are in the muted text colour, and the header has a one-pixel bottom border in the hairline colour

#### Scenario: Hovered row
- **WHEN** the pointer is over a row
- **THEN** that row's cells have the muted background, its first and last cells have rounded outer corners, and other rows have no background

#### Scenario: First row hovered
- **WHEN** the pointer is over the first row
- **THEN** a gap of at least 4 CSS pixels separates the header's hairline from that row's fill

### Requirement: The list at larger text
With text at 200%, the list page SHALL NOT scroll sideways at 375 or 1024 CSS pixels wide, every post's title (or untitled date) SHALL stay visible, and every status tab SHALL be reachable. The status tabs SHALL scroll within their own row when they don't fit, and the toolbar SHALL wrap instead of shrinking the search field.

#### Scenario: Phone at 200% text
- **WHEN** the list is shown 375 CSS pixels wide with text at 200%
- **THEN** the page is no wider than the screen, the status tab row scrolls sideways to show Published, and the search field is at least as wide as its placeholder text

#### Scenario: Laptop at 200% text
- **WHEN** the list is shown 1024 CSS pixels wide with text at 200%
- **THEN** the page is no wider than the screen and every post's title is visible

### Requirement: Touch targets on large touch screens
From 1024 CSS pixels, on a coarse pointer (a touch screen), the status panel links, the search field, the Remove tag control, the sort header links and the row menu buttons SHALL each have an interactive area at least 44 CSS pixels tall, and the icon-only ones at least 44 by 44. With a fine pointer they keep their compact sizes.

#### Scenario: Tablet in landscape
- **WHEN** the list with a tag filter is shown 1280 CSS pixels wide on a touch screen
- **THEN** the status panel links, search field, sort header links and Remove tag and row menu buttons each have an interactive area at least 44 CSS pixels tall, and the Remove tag and row menu buttons at least 44 wide

#### Scenario: Mouse keeps compact sizes
- **WHEN** the same list is shown 1280 CSS pixels wide with a mouse
- **THEN** the row menu buttons are 32 by 32 CSS pixels and the search field 38 CSS pixels tall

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

### Requirement: The post list links every post
`/` SHALL show one page of `GET /studio/posts`, in the API's order. For each post it SHALL show its title as a link to `/posts/{id}`, its status in words ("Draft" or "Published"), its tag names, its dates as "Table on a laptop, stacked rows on a phone" says, and a menu button. A post without a title SHALL show as in "Untitled posts stand out in the list", its date being the link. The page SHALL have one `h1`, "Posts". Drafts and published posts SHALL both appear.

#### Scenario: Drafts and published posts
- **WHEN** the API lists a draft "Plans" updated on 28 Dec 2026 and a published "Hello" updated on 27 Dec 2026
- **THEN** `/` responds 200 and shows "Plans" before "Hello", with "Draft" and "Published", their tag names and their dates

#### Scenario: Titles open the editor
- **WHEN** the list shows the post "Hello" and the untitled post from 27 December 2026, at 1280 and at 375 CSS pixels wide
- **THEN** "Hello" and "27 December 2026" are links to `/posts/{id}` of each post, the untitled one still announced as "Untitled: 27 December 2026", and following "Hello" opens its editor

#### Scenario: API fails
- **WHEN** the API answers `GET /studio/posts` with 500
- **THEN** `/` responds 500 with the error page

### Requirement: Not-found and error pages
With a session cookie, an address the studio doesn't have, or a post the API doesn't have, SHALL get status 404 with a page that links to the list. An API failure, an API answer the studio can't use, or a missing API address SHALL get status 500 with an error page that links to the list. Neither page SHALL show anything from the API's error or a stack trace.

#### Scenario: Address the studio doesn't have
- **WHEN** the owner opens `/drafts`
- **THEN** the studio responds 404 with the 404 page, which links to `/`

#### Scenario: Error details stay hidden
- **WHEN** the API answers 500 with a problem `detail`
- **THEN** the studio's 500 response contains neither that detail nor a stack trace

#### Scenario: Unknown address without a session
- **WHEN** a browser without the session cookie opens `/drafts`
- **THEN** it is redirected to `/sign-in` before any 404

### Requirement: New post button
The list SHALL offer a "New post" link to `/posts/new`. From 1024 CSS pixels it SHALL be the page's primary button at the right of the heading row, labelled "New post", on the orange accent with a label contrast of at least 4.5:1. Narrower, it SHALL be a 44 by 44 CSS pixel orange button with a "+" icon, named "New post", in the heading row before the Account button.

#### Scenario: Laptop
- **WHEN** `/` is shown 1280 CSS pixels wide, in light and in dark
- **THEN** a link labelled "New post" is at the right end of the "Posts" heading row, its text has a contrast of at least 4.5:1 with its background, and following it opens `/posts/new`

#### Scenario: Phone
- **WHEN** `/` is shown 375 CSS pixels wide
- **THEN** a link named "New post" with a "+" icon, at least 44 by 44 CSS pixels, is in the heading row before the Account button, and the page doesn't scroll sideways

#### Scenario: Empty list
- **WHEN** the API lists no posts
- **THEN** the New post button is still shown

### Requirement: Account menu
The Account menu's button SHALL have a person icon and be named "Account", and SHALL open a menu with a "Theme" group of System, Light and Dark, the current one checked, then a separator and "Sign out". Picking a theme SHALL apply it at once, with no reload and no request to the server. Closing the menu without picking SHALL change nothing.

#### Scenario: Default choice
- **WHEN** the owner, with no theme chosen before, opens the Account menu on `/` at 1280 CSS pixels wide
- **THEN** the menu lists System, Light and Dark under "Theme", in that order, with System checked, then "Sign out"

#### Scenario: Picking Dark
- **WHEN** the system setting is light and the owner picks Dark
- **THEN** the page turns dark without a reload or a request to the studio, the menu closes, and reopening it shows Dark checked

#### Scenario: Closing without picking
- **WHEN** the owner opens the Account menu and presses Escape
- **THEN** the menu closes, focus returns to its button, and the theme and the cookie are unchanged

#### Scenario: On a phone
- **WHEN** the owner opens the Account menu at 375 CSS pixels wide
- **THEN** each item is at least 44 CSS pixels tall, and the Account button is at least 44 by 44 CSS pixels

### Requirement: Where the Account menu is
From 1024 CSS pixels every studio page except the sign-in pages SHALL show the Account button at the rail's foot. Narrower, every page with a page heading (the list, 404 and error pages) SHALL show it beside the heading; the phone editor SHALL have none, and the owner reaches it through Posts.

#### Scenario: Laptop editor
- **WHEN** `/posts/{id}` is shown 1280 CSS pixels wide
- **THEN** the Account button is at the rail's foot

#### Scenario: Phone editor
- **WHEN** `/posts/{id}` is shown 375 CSS pixels wide
- **THEN** the editor's header has no Account button

### Requirement: The Wi-Fi address is the one address
When the studio runs with `STUDIO_HOST` set, a page navigation (`Sec-Fetch-Mode: navigate`) whose `Host` is `127.0.0.1` or `localhost` SHALL be redirected to the same path and query at `https://<STUDIO_HOST>:<port>`, so the owner's cookie lives at one origin. Other requests to the loopback names, such as Next's own fetches, SHALL be answered as usual.

#### Scenario: Opened at localhost
- **WHEN** the Wi-Fi command runs with `STUDIO_HOST=MacBook-Pro.local` and the owner opens `https://localhost:3002/posts/x`
- **THEN** the browser lands on `https://macbook-pro.local:3002/posts/x`

#### Scenario: Already at the Wi-Fi address
- **WHEN** a navigation's `Host` already equals `STUDIO_HOST`, also when `STUDIO_HOST` is `localhost`
- **THEN** it is not redirected

#### Scenario: Not a navigation
- **WHEN** a request to `localhost:3002` carries `Sec-Fetch-Mode: cors` or no `Sec-Fetch-Mode`
- **THEN** it is not redirected
