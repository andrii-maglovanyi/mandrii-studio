# Spec Delta

## MODIFIED Requirements

### Requirement: The post list shows every post
`/` SHALL show one page of `GET /studio/posts`, in the API's order. For each post it SHALL show its title as a link to `/posts/{id}`, its status in words ("Draft" or "Published"), its tag names, its dates and a menu button. A post without a title SHALL show as in "Untitled posts stand out in the list". The page SHALL have one `h1`, "Posts". Drafts and published posts SHALL both appear.

#### Scenario: Drafts and published posts
- **WHEN** the API lists a draft "Plans" updated on 28 Dec 2026 and a published "Hello" updated on 27 Dec 2026
- **THEN** `/` responds 200 and shows "Plans" before "Hello", each linking to `/posts/{id}`, with "Draft" and "Published", their tag names and their dates

#### Scenario: API fails
- **WHEN** the API answers `GET /studio/posts` with 500
- **THEN** `/` responds 500 with the error page

### Requirement: Dates show London date and time
Each date SHALL show relative to the time of the request: "just now" under a minute or in the future, then "N minutes ago", "N hours ago" and "N days ago" (singular for 1) up to 7 days, then day, short month name and year (`27 Dec 2026`) in the `Europe/London` time zone, whatever time zone the server runs in. The `<time>` element's `dateTime` SHALL be the API's value unchanged. A post never published SHALL show "Not published" as its publication date.

#### Scenario: Winter time
- **WHEN** the page is requested at `2027-01-10T12:00:00Z` and a post's `updatedAt` is `2026-12-27T23:30:00.000Z`
- **THEN** its updated date reads `27 Dec 2026`

#### Scenario: Summer time
- **WHEN** the page is requested at `2026-07-20T12:00:00Z` and a post's `updatedAt` is `2026-06-30T23:30:00.000Z`
- **THEN** its updated date reads `1 Jul 2026`

#### Scenario: Hours ago
- **WHEN** the page is requested at `2026-12-28T02:30:00Z` and a post's `updatedAt` is `2026-12-27T23:30:00.000Z`
- **THEN** its updated date reads `3 hours ago`

#### Scenario: Days ago
- **WHEN** the page is requested at `2026-12-28T12:00:00Z` and a post was created at `2026-12-21T12:00:01Z`
- **THEN** its created date reads `6 days ago`, and one created at `2026-12-21T12:00:00Z` reads `21 Dec 2026`

#### Scenario: Sorted by publication date, never published
- **WHEN** a post's `publishedAt` is null
- **THEN** its publication date reads `Not published`

### Requirement: Status filter and sort
The page SHALL list All, Drafts and Published as links, in a sidebar at 1024 CSS pixels and wider and as a row of tabs when narrower, with the current one marked. The sort SHALL be chosen from the table's column headers, or from a sort select when narrower than 1024 CSS pixels. Every choice SHALL keep the search and tag, start from the first page, and send the API only the values that differ from its defaults.

#### Scenario: Drafts, oldest created first
- **WHEN** the owner, on a page opened with a cursor, follows Drafts, then the Created header twice
- **THEN** the API receives `status=draft`, `sort=createdAt` and `order=asc`, no `cursor`, and Drafts and the Created header are marked as current

#### Scenario: Keeps the tag
- **WHEN** the owner, on `/?tag=go&q=sea`, follows Drafts
- **THEN** the API receives `status=draft`, `tag=go` and `q=sea`

#### Scenario: Sort select on a phone
- **WHEN** the owner, 375 CSS pixels wide, chooses "Title, A to Z" in the sort select
- **THEN** the API receives `sort=title` and `order=asc`

#### Scenario: Defaults
- **WHEN** the owner follows All on a list with no search, tag or sort
- **THEN** the API receives `GET /studio/posts` with no query parameters

#### Scenario: Unknown query parameter
- **WHEN** the owner opens `/?utm_source=x&status=draft`
- **THEN** the page shows the drafts, and the API receives `status=draft` and no `utm_source`

### Requirement: Tag filter
Each tag name in the list SHALL be a link to the list filtered by that tag's slug, keeping the status, search, sort and order and starting from the first page. While a tag filter is active, the toolbar SHALL name the tag's slug and offer a control that removes it, keeping the other choices.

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
When `status`, `tag`, `q`, `sort`, `order` or `cursor` in the page's address is given more than once, when `status`, `tag`, `sort` or `order` has a value the API's contract doesn't allow, or when `cursor` is longer than the API allows, the page SHALL say the link isn't valid, offer a link to all posts and SHALL NOT call the API. A single empty value SHALL count as not given. The cursor is opaque: its characters are left to the API.

#### Scenario: Unknown status
- **WHEN** the owner opens `/?status=archived`
- **THEN** the page says the link isn't valid, links to `/`, and the API receives no request

#### Scenario: Repeated parameter
- **WHEN** the owner opens `/?sort=createdAt&sort=updatedAt` or `/?q=a&q=b`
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
Every load of the list SHALL request the API anew, and so SHALL every successful row action, for both the list and the counts. The studio SHALL NOT serve an earlier answer, and going Back after a row action SHALL NOT show the list from before it.

#### Scenario: Two loads
- **WHEN** the owner loads `/` twice
- **THEN** the API receives two list requests and two count requests

#### Scenario: Back after a delete
- **WHEN** the owner deletes "Hello", follows a tag, then goes Back
- **THEN** the list doesn't show "Hello"

#### Scenario: API unreachable
- **WHEN** the API can't be reached or doesn't answer within 8 seconds
- **THEN** `/` responds 500 with the error page

### Requirement: The list works without JavaScript and on phones
With JavaScript turned off, the list, its status links, sorting, tag links, paging links and the search form (sent with Enter) SHALL work; the row menu and its actions MAY need JavaScript. At 375 CSS pixels wide the page SHALL not scroll sideways and SHALL show every post's title (or, for an untitled post, its date and slug), status, tags, date and menu button.

#### Scenario: No JavaScript
- **WHEN** the owner, with JavaScript turned off, follows Drafts, a column header, a tag and "Next page", and sends a search with Enter
- **THEN** each page shows the posts the API returned for those choices

#### Scenario: Phone width
- **WHEN** the list with a long title, an untitled post with a 100-character slug and several tags is shown 375 CSS pixels wide
- **THEN** the page is no wider than the screen, the statuses show as tabs, and each post's title or date and slug, status, tags, date and menu button are visible

## ADDED Requirements

### Requirement: Search the list
The toolbar SHALL have a search field showing the current `q`. Typing SHALL update the list and the address after a short pause, with `q` trimmed, from the first page, keeping the status, tag, sort and order; clearing the field or leaving only whitespace SHALL remove `q`. The field SHALL accept at most 100 characters. Without JavaScript, Enter SHALL send the same search.

#### Scenario: Type a search
- **WHEN** the owner, on a list of drafts sorted by title, types " sea walk "
- **THEN** the address and the API request carry `q=sea walk` with `status=draft` and `sort=title`, and no `cursor`

#### Scenario: Clear the search
- **WHEN** the owner empties the search field, or leaves only spaces in it
- **THEN** the API receives no `q`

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
Each post SHALL have a menu button named after the post ("Actions for Hello", or for an untitled post its date). The menu SHALL offer View on site for published posts only, Publish for drafts or Unpublish for published posts, and Delete. It SHALL open and be used with the keyboard as well as the pointer.

#### Scenario: Menu of a draft
- **WHEN** the owner opens the menu of a draft
- **THEN** it offers Publish and Delete, and no View on site or Unpublish

#### Scenario: Menu of a published post
- **WHEN** the owner opens the menu of a published post with the keyboard
- **THEN** it offers View on site, Unpublish and Delete, and Escape closes it with focus back on the button

### Requirement: View on site
View on site SHALL open the post on the public site, at `SITE_URL` followed by `/posts/{slug}`, in a new tab. When `SITE_URL` isn't set, the menu SHALL leave the item out.

#### Scenario: Published post
- **WHEN** `SITE_URL` is `http://127.0.0.1:3001` and the owner chooses View on site for the post with slug `hello`
- **THEN** a new tab opens `http://127.0.0.1:3001/posts/hello`

#### Scenario: No site address
- **WHEN** `SITE_URL` isn't set
- **THEN** no menu offers View on site

### Requirement: Publish and unpublish from the list
Choosing Publish or Unpublish SHALL change the row's status at once and call the API's publication route for that post. When the API confirms, the list and the counts SHALL be read again. A 404 SHALL count as done for Unpublish and as a failure for Publish.

#### Scenario: Publish a draft
- **WHEN** the owner chooses Publish for the draft "Plans"
- **THEN** the row shows "Published" before the API answers, the API receives `PUT /studio/posts/{id}/publication`, and then the list and counts are requested again

#### Scenario: Publish fails
- **WHEN** the owner chooses Publish for "Plans" and the API answers 500
- **THEN** the row shows "Draft" again and the page shows an error naming "Plans"

### Requirement: Delete from the list after confirmation
Choosing Delete SHALL open a dialog titled with the post's name (`Delete "Hello"?`) that says it can't be undone, with Delete and Cancel. Confirming SHALL remove the row at once and call `DELETE /studio/posts/{id}`; when the API confirms, or answers 404, the list and the counts SHALL be read again. Cancel or Escape SHALL close the dialog and change nothing.

#### Scenario: Delete a post
- **WHEN** the owner chooses Delete for "Hello" and confirms
- **THEN** the row disappears before the API answers, the API receives `DELETE /studio/posts/{id}`, and then the list and counts are requested again

#### Scenario: Cancel
- **WHEN** the owner chooses Delete for "Hello" and presses Cancel or Escape
- **THEN** the dialog closes, the row stays, and the API receives no delete

#### Scenario: Delete fails
- **WHEN** the owner confirms deleting "Hello" and the API answers 500 or can't be reached
- **THEN** the row comes back and the page shows an error naming "Hello"

### Requirement: Row action errors
A failed row action SHALL show one message at the top of the list, announced to screen readers, naming the post and the action ("Couldn't delete "Hello". Try again."), and SHALL NOT show anything from the API's error. The message SHALL stay until the next action or until the owner dismisses it.

#### Scenario: Error details stay hidden
- **WHEN** a delete fails and the API's problem has a `detail`
- **THEN** the message names the post and the action and doesn't contain that `detail`

### Requirement: Table on a laptop, stacked rows on a phone
At 1024 CSS pixels wide and more, the list SHALL be a table with the columns Title (with the tags under it), Status, Updated, Created and Published, and a menu button per row. Narrower, each post SHALL be a stacked row with its title, status, the date the list is sorted by with its label, its tags and the menu button.

#### Scenario: Laptop width
- **WHEN** the list is shown 1280 CSS pixels wide
- **THEN** it is a table whose header cells are Title, Status, Updated, Created and Published, with one row per post

#### Scenario: Phone row
- **WHEN** the list sorted by creation date is shown 375 CSS pixels wide
- **THEN** each post shows "Created" with its relative date, and the page has no table

### Requirement: Exact date on hover
Every relative or short date SHALL show, on hover, its exact date and 24-hour time in `Europe/London` (`28 Dec 2026, 14:05`).

#### Scenario: Winter time on hover
- **WHEN** a post's `updatedAt` is `2026-12-27T23:30:00.000Z`
- **THEN** hovering its date shows `27 Dec 2026, 23:30`

#### Scenario: Summer time on hover
- **WHEN** a post's `updatedAt` is `2026-06-30T23:30:00.000Z`
- **THEN** hovering its date shows `1 Jul 2026, 00:30`

### Requirement: Sortable column headers
The Title, Updated, Created and Published headers SHALL be links that sort by their column, and the sorted header SHALL be marked with its order for assistive technology. Following the sorted header SHALL reverse the order; another header SHALL start A to Z for Title and newest first for dates. The Status header SHALL NOT sort.

#### Scenario: Sort by title
- **WHEN** the owner follows the Title header on the default list
- **THEN** the API receives `sort=title` and `order=asc`, and the Title header is marked as sorted ascending

#### Scenario: Reverse the current sort
- **WHEN** the owner, on the default list, follows the Updated header
- **THEN** the API receives `order=asc` and no `sort`

#### Scenario: Status doesn't sort
- **WHEN** the table is shown
- **THEN** the Status header contains no link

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

### Requirement: No results names the search
On a first page with a search that matches no post, the list SHALL say no posts match the search, quoting it, and offer a control that clears the search, keeping the status and tag.

#### Scenario: No match for a search
- **WHEN** the owner searches for "sea walk" on the drafts and the API returns no posts
- **THEN** the page says `No posts match "sea walk".`, and clearing the search shows the drafts without `q`
