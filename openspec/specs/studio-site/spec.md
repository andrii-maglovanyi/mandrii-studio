# studio-site Specification

## Purpose

What the owner sees in the studio app: where it listens, the list of every post with its paging, filters and sorting, its messages for bad links and empty lists, and its 404 and error pages. All data comes from the API's studio routes.

## Requirements

### Requirement: The studio listens only on this machine
The studio's development and production commands SHALL listen on `127.0.0.1` only, on port 3002 unless `PORT` names another, so no other machine can reach it while the API's studio routes are unauthenticated.

#### Scenario: Started from the repo
- **WHEN** the owner runs the studio's development or production command without `PORT`
- **THEN** it answers at `http://127.0.0.1:3002`

#### Scenario: Reached from another address
- **WHEN** a client connects to the studio's port on any of the machine's addresses other than `127.0.0.1`
- **THEN** the connection is refused

### Requirement: The post list shows every post
`/` SHALL show one page of `GET /studio/posts` as a list, in the API's order. For each post it SHALL show its title as a link to `/posts/{id}`, its status in words ("Draft" or "Published"), its tag names and the date the list is sorted by. A post without a title SHALL show the link as in "Untitled posts stand out in the list". The page SHALL have one `h1`. Drafts and published posts SHALL both appear.

#### Scenario: Drafts and published posts
- **WHEN** the API lists a draft "Plans" updated on 28 Dec 2026 and a published "Hello" updated on 27 Dec 2026
- **THEN** `/` responds 200 and shows "Plans" before "Hello", each linking to `/posts/{id}`, with "Draft" and "Published", their tag names and their update dates

#### Scenario: API fails
- **WHEN** the API answers `GET /studio/posts` with 500
- **THEN** `/` responds 500 with the error page

### Requirement: Dates show London date and time
The date of each post SHALL show as day, short month name, year, and 24-hour time (`28 Dec 2026, 14:05`) in the `Europe/London` time zone, whatever time zone the server runs in, labelled with what it is ("Updated", "Created" or "First published", since a post keeps its first publication date when unpublished). The `<time>` element's `dateTime` SHALL be the API's value unchanged. A post never published, sorted by publication date, SHALL say "Not published".

#### Scenario: Winter time
- **WHEN** a post's `updatedAt` is `2026-12-27T23:30:00.000Z`
- **THEN** it shows as `Updated 27 Dec 2026, 23:30`

#### Scenario: Summer time
- **WHEN** a post's `updatedAt` is `2026-06-30T23:30:00.000Z`
- **THEN** it shows as `Updated 1 Jul 2026, 00:30`

#### Scenario: Sorted by publication date, never published
- **WHEN** the list is sorted by publication date and a post's `publishedAt` is null
- **THEN** the post says `Not published`

### Requirement: Status filter and sort
The list SHALL have a form, sent with GET to `/`, to choose the status (all, drafts, published), the date to sort by (last updated, created, published) and the order (newest or oldest first). The form SHALL show the current choices and keep an active tag filter. Choosing again SHALL show the first page. The studio SHALL send the API only the choices that differ from its defaults.

#### Scenario: Drafts, oldest created first
- **WHEN** the owner, on a page opened with a cursor, chooses drafts, created and oldest first, and sends the form
- **THEN** the API receives `status=draft`, `sort=createdAt` and `order=asc`, no `cursor`, and the form shows those choices

#### Scenario: Keeps the tag
- **WHEN** the owner, on `/?tag=go`, chooses drafts and sends the form
- **THEN** the API receives `status=draft` and `tag=go`

#### Scenario: Defaults
- **WHEN** the owner sends the form with all statuses, last updated and newest first
- **THEN** the API receives `GET /studio/posts` with no query parameters

#### Scenario: Unknown query parameter
- **WHEN** the owner opens `/?utm_source=x&status=draft`
- **THEN** the page shows the drafts, and the API receives `status=draft` and no `utm_source`

### Requirement: Tag filter
Each tag name in the list SHALL be a link to the list filtered by that tag's slug, keeping the status, sort and order and starting from the first page. While a tag filter is active, the page SHALL name the tag's slug and offer a link that removes it, keeping the other choices.

#### Scenario: Follow a tag
- **WHEN** the owner, on a list of drafts, follows the tag "Go" on a post
- **THEN** the API receives `status=draft` and `tag=go`, and the page names `go` with a link to remove it

#### Scenario: Remove the tag
- **WHEN** the owner follows the link that removes the tag
- **THEN** the API receives `status=draft` and no `tag`

#### Scenario: Tag no post carries
- **WHEN** the owner opens `/?tag=unused` and the API returns no posts
- **THEN** the page says no posts match the filters, names `unused` and offers the link that removes it

### Requirement: The list pages forward
When the API's `nextCursor` is not null, the list SHALL end with a "Next page" link that carries the cursor, URL-encoded, and the current status, tag, sort and order. A page opened with a cursor SHALL also have a "First page" link with the same choices and no cursor. On the last page there SHALL be no "Next page" link.

#### Scenario: Next page with filters
- **WHEN** the first page of drafts sorted by creation date has a `nextCursor` and the owner follows "Next page"
- **THEN** the API receives that cursor with `status=draft` and `sort=createdAt`, and the page shows the next posts and a "First page" link

#### Scenario: Last page
- **WHEN** the API returns `nextCursor: null`
- **THEN** the page has no "Next page" link

### Requirement: Links with bad values
When `status`, `tag`, `sort`, `order` or `cursor` in the page's address is given more than once, when `status`, `tag`, `sort` or `order` has a value the API's contract doesn't allow, or when `cursor` is over 400 characters, the page SHALL say the link isn't valid, offer a link to all posts and SHALL NOT call the API. A single empty value SHALL count as not given. The cursor is opaque: its characters are left to the API.

#### Scenario: Unknown status
- **WHEN** the owner opens `/?status=archived`
- **THEN** the page says the link isn't valid, links to `/`, and the API receives no request

#### Scenario: Repeated parameter
- **WHEN** the owner opens `/?sort=createdAt&sort=updatedAt`
- **THEN** the page says the link isn't valid, and the API receives no request

#### Scenario: Empty value
- **WHEN** the owner opens `/?status=&sort=`
- **THEN** the page shows the default list, and the API receives no `status` or `sort`

#### Scenario: Repeated with an empty value
- **WHEN** the owner opens `/?status=&status=draft`
- **THEN** the page says the link isn't valid, and the API receives no request

### Requirement: Page links the API rejects
When the API answers 400 to a request with a cursor, the page SHALL say the page link no longer works and offer a "First page" link with the same status, tag, sort and order. A 400 to a request without a cursor SHALL get the error page.

#### Scenario: Cursor from another query
- **WHEN** the owner opens `/?status=draft&cursor=stale` and the API answers 400
- **THEN** the page says the page link no longer works and links to `/?status=draft`

### Requirement: Empty lists
On a first page with no filter and no posts, the list SHALL say there are no posts yet. On a first page with a status or tag filter that matches no post, it SHALL say no posts match the filters and offer a link to all posts. On an empty page opened with a cursor, it SHALL say there are no more posts and offer the "First page" link.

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
Every load of the list SHALL request the API anew. The studio SHALL NOT serve an earlier answer.

#### Scenario: Two loads
- **WHEN** the owner loads `/` twice
- **THEN** the API receives two requests

#### Scenario: API unreachable
- **WHEN** the API can't be reached or doesn't answer within 8 seconds
- **THEN** `/` responds 500 with the error page

### Requirement: 404 and error pages
An address the studio doesn't have, including `/posts/{id}` until the post page exists, SHALL get status 404 with a page that links to the list. An API failure, an API answer the studio can't use, or a missing API address SHALL get status 500 with an error page that links to the list. Neither page SHALL show anything from the API's error or a stack trace.

#### Scenario: Post link before the editor exists
- **WHEN** the owner follows a post's title link
- **THEN** the studio responds 404 with the 404 page

#### Scenario: Error details stay hidden
- **WHEN** the API answers 500 with a problem `detail`
- **THEN** the studio's 500 response contains neither that detail nor a stack trace

### Requirement: The list works without JavaScript and on phones
The list, its form, its tag links and its paging links SHALL work with JavaScript turned off. At 375 CSS pixels wide the page SHALL not scroll sideways and SHALL show every post's title (or, for an untitled post, its date and slug), status, tags and date.

#### Scenario: No JavaScript
- **WHEN** the owner sends the form and follows a tag and "Next page" with JavaScript turned off
- **THEN** each page shows the posts the API returned for those choices

#### Scenario: Phone width
- **WHEN** the list with a long title, an untitled post with a 100-character slug and several tags is shown 375 CSS pixels wide
- **THEN** the page is no wider than the screen, and each post's title or date and slug, status, tags and date are visible

### Requirement: Response headers
Every studio response SHALL send `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and `X-Frame-Options: DENY`, and no `X-Powered-By`.

#### Scenario: List page headers
- **WHEN** a client fetches `/`
- **THEN** the response has `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY` and no `X-Powered-By`

#### Scenario: 404 page headers
- **WHEN** a client fetches an address the studio doesn't have
- **THEN** the 404 response has the same headers

### Requirement: Only local host names are served
The studio SHALL answer a request only when its `Host` names `127.0.0.1` or `localhost` (any port). Any other `Host` SHALL get status 421 with a short plain-text body and SHALL NOT reach a page or the API, so a web page in the owner's browser can't read the studio by pointing its own domain at 127.0.0.1 (DNS rebinding).

#### Scenario: Local host name
- **WHEN** a client sends `GET /` with `Host: 127.0.0.1:3002` or `Host: localhost:3002`
- **THEN** the studio answers as usual

#### Scenario: Other host name
- **WHEN** a client connected to 127.0.0.1 sends `GET /` with `Host: evil.example:3002`
- **THEN** the studio responds 421, and the API receives no request

### Requirement: Untitled posts stand out in the list
A post without a title SHALL show as its link text its publication date, or its creation date when never published, as day, month name and year (`27 December 2026`) in the `Europe/London` time zone. The link SHALL be in italics and the muted text colour, so it differs from a title by more than colour, its accessible name SHALL start with "Untitled:", and the post's slug SHALL follow it in muted text.

#### Scenario: Untitled draft
- **WHEN** the API lists a draft with `title` null, `publishedAt` null, `createdAt` `2026-12-27T23:30:00.000Z` and slug `sea-walk`, and a post titled "Hello"
- **THEN** the draft's link reads "27 December 2026" in italics and the muted colour, is announced as "Untitled: 27 December 2026", and is followed by `sea-walk`
- **AND** "Hello" shows upright in the normal title colour, with no "Untitled:" in its name and no slug

#### Scenario: Untitled post once published
- **WHEN** the API lists a post with `title` null, `createdAt` on 1 January 2027 and `publishedAt` on 5 January 2027
- **THEN** its link reads "5 January 2027"
