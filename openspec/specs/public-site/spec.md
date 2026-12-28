# public-site Specification

## Purpose

What visitors see at `mandrii.com`: the published posts as a paged list and as individual pages, rendered on the server from the public API so readers, search engines and link-preview crawlers get complete HTML for every post.

## Requirements

### Requirement: The home page lists published posts
`/` SHALL show the first page of `GET /posts` as a list, newest first: for each post its title as a link to `/posts/{slug}`, its publication date and its tag names; an untitled post as in "An untitled post is named by its date". The page SHALL have one `h1`. With no published posts it SHALL say there are no posts yet. Drafts SHALL never appear. Query parameters other than `cursor` (for example `utm_source` or `fbclid` added by a sharing site) SHALL be ignored and SHALL NOT be sent to the API.

#### Scenario: Two published posts
- **WHEN** the API lists "Second post" published on 5 Jan 2027 and "First post" published on 1 Jan 2027
- **THEN** `/` responds 200 and shows "Second post" before "First post", each linking to its `/posts/{slug}`, with its date and tag names

#### Scenario: Untitled post
- **WHEN** the API lists a post with `title` null published at `2026-12-27T23:30:00.000Z`, with the tag "Sea"
- **THEN** `/` shows "27 December 2026" as that post's link to its `/posts/{slug}`, followed by "Sea", and doesn't show the date a second time

#### Scenario: No posts
- **WHEN** the API returns no posts
- **THEN** `/` responds 200 and says there are no posts yet, with no "Older posts" link

#### Scenario: Unknown query parameter
- **WHEN** a visitor opens `/?utm_source=telegram`
- **THEN** the site responds 200 with the first page, and the API receives `GET /posts` with no `utm_source`

### Requirement: Dates show the London calendar day
Publication dates SHALL show as day, month name and year (`27 December 2026`), on the calendar day in the `Europe/London` time zone, whatever time zone the server runs in. The `<time>` element's `dateTime` SHALL be the API's `publishedAt` unchanged.

#### Scenario: Winter date
- **WHEN** a post's `publishedAt` is `2026-12-27T23:30:00.000Z`
- **THEN** it shows as `27 December 2026`

#### Scenario: Summer date
- **WHEN** a post's `publishedAt` is `2026-06-30T23:30:00.000Z` (00:30 on 1 July in London)
- **THEN** it shows as `1 July 2026`

### Requirement: The list pages through older posts
When the API's `nextCursor` is not null, the list SHALL end with an "Older posts" link to `/?cursor={nextCursor}`, with the cursor URL-encoded, and `/?cursor={c}` SHALL show the page the API returns for that cursor. On the last page there SHALL be no "Older posts" link. A cursor the API rejects, an empty `cursor` and a `cursor` given more than once SHALL get the 404 page; the site SHALL NOT call the API for an empty or repeated cursor.

#### Scenario: Next page
- **WHEN** the first page has a `nextCursor` and a visitor follows "Older posts"
- **THEN** the URL is `/?cursor={nextCursor}` and the page shows the next posts from the API

#### Scenario: Cursor with reserved characters
- **WHEN** the API's `nextCursor` contains `+`, `/` or `=` (outside the current contract, which allows only `A-Z`, `a-z`, `0-9`, `_` and `-`; the site treats the cursor as opaque)
- **THEN** following "Older posts" sends the API exactly that cursor

#### Scenario: Last page
- **WHEN** the API returns `nextCursor: null`
- **THEN** the page has no "Older posts" link

#### Scenario: Rejected cursor
- **WHEN** a visitor opens `/?cursor=not-a-cursor` and the API answers 400
- **THEN** the site responds 404 with the 404 page

#### Scenario: Empty or repeated cursor
- **WHEN** a visitor opens `/?cursor=` or `/?cursor=a&cursor=b`
- **THEN** the site responds 404 with the 404 page and doesn't call the API

### Requirement: A post page shows one published post
`/posts/{slug}` SHALL show the post the API returns for `GET /posts/{slug}`: its title as the page's only `h1`, its publication date, its tag names and its body rendered as Markdown; a post without a title SHALL follow "An untitled post is named by its date". The page SHALL have a link back to `/`. When the API answers 404 or 414 for the slug, the site SHALL respond 404 with the 404 page.

#### Scenario: Published post
- **WHEN** the API returns the post "Hello world" for the slug `hello-world`
- **THEN** `/posts/hello-world` responds 200 with "Hello world" as its `h1`, its date, its tags and its rendered body

#### Scenario: Untitled post
- **WHEN** the API returns a post with `title` null, published at `2026-12-27T23:30:00.000Z`, with the tag "Sea" and the body "Went to the sea today."
- **THEN** the page's `h1` is "27 December 2026" inside a `<time>` whose `dateTime` is that `publishedAt`, the tag "Sea" and the body show below it, and "27 December 2026" appears only once

#### Scenario: Unknown or unpublished post
- **WHEN** the API answers 404 for the slug, as it does for a draft, an unknown slug and a malformed one
- **THEN** the site responds 404 with the 404 page

#### Scenario: Slug too long
- **WHEN** a visitor opens `/posts/` followed by 101 characters and the API answers 414
- **THEN** the site responds 404 with the 404 page

### Requirement: Post bodies render as Markdown
A post body SHALL be rendered as CommonMark plus GitHub Flavored Markdown (tables, task lists, strikethrough, autolinks). Headings SHALL render one level lower (`#` as `h2` through `#####` as `h6`), and `######` SHALL stay `h6`, so the title stays the only `h1`.

#### Scenario: Markdown formatting
- **WHEN** a body holds `**bold**`, a `## Heading`, a list and a GFM table
- **THEN** the page shows bold text, the heading as an `h3`, a list and a table

#### Scenario: Heading levels
- **WHEN** a body holds `# One`, `##### Five` and `###### Six`
- **THEN** they render as `h2`, `h6` and `h6`, and the page still has one `h1`

### Requirement: Post bodies render no raw HTML, unsafe links or images
Raw HTML in a body SHALL be dropped: neither rendered as elements nor shown as text. A link whose URL the renderer treats as unsafe (such as `javascript:`) SHALL render as plain text, not as a link. Images SHALL NOT be rendered or fetched; their alt text SHALL show in their place.

#### Scenario: Raw HTML
- **WHEN** a body holds `<script>alert(1)</script>` and, in a separate paragraph, `hi <b>bold</b> end`
- **THEN** the page's visible text contains `hi bold end` and contains neither `<script>`, `alert(1)` nor `<b>`, and the page has no `script` or `b` element from the body

#### Scenario: Script link
- **WHEN** a body holds `[click](javascript:alert(1))`
- **THEN** "click" shows as plain text, and the body has no link with a `javascript:` or empty URL

#### Scenario: Image
- **WHEN** a body holds `![A diagram](http://127.0.0.1:4010/diagram.png)`
- **THEN** the page has no `img` element from the body, shows "A diagram", and nothing requests `/diagram.png`

### Requirement: Pages carry their own title and preview tags
Every page SHALL have a `<title>` and `lang="en"`. A post page's `<title>` SHALL be the post's title, or its publication date for a post without one, followed by ` · Mandrii`; its `og:title` SHALL be that title or date alone, with `og:type` `article` and `article:published_time` set to `publishedAt`. The home page's `<title>` SHALL be `Mandrii`.

#### Scenario: Post page tags
- **WHEN** a crawler fetches `/posts/hello-world` without running JavaScript
- **THEN** the HTML has `<title>Hello world · Mandrii</title>`, `og:title` "Hello world", `og:type` `article`, and `article:published_time` equal to the post's `publishedAt`

#### Scenario: Untitled post tags
- **WHEN** a crawler fetches the page of a post with `title` null published at `2026-12-27T23:30:00.000Z`
- **THEN** the HTML has `<title>27 December 2026 · Mandrii</title>` and `og:title` "27 December 2026"

#### Scenario: Crawler not on Next's bot list
- **WHEN** a crawler whose user agent Next doesn't recognise as a bot fetches a post page nobody has requested yet
- **THEN** the `<title>` and `og:*` tags are inside `<head>`

#### Scenario: Unknown post title
- **WHEN** a crawler fetches a post page the API answers 404 for
- **THEN** the response is 404 and its title is not that of any post

### Requirement: API failures show an error page
When the API answers with any status the site doesn't handle above (such as a 5xx), can't be reached, or the site has no API address configured, the page SHALL respond with status 500 and an error page saying the page couldn't be loaded. It SHALL NOT show a partial list or post. Neither the visible page nor the HTML response SHALL contain the error's message, the API's problem `detail` or a stack trace.

#### Scenario: API returns 500
- **WHEN** the API answers `GET /posts` with 500
- **THEN** `/` responds 500, and the page shows the error message

#### Scenario: API unreachable
- **WHEN** the API doesn't accept connections
- **THEN** the page responds 500 and shows the error message, and the HTML response contains no technical detail

### Requirement: Error statuses come in the first response
The 404 and error pages SHALL have the right status code in the first response. Their text MAY appear only after the page's JavaScript runs. The site does not check the shape of a 200 response at run time; the contract and the generated types are the guarantee.

#### Scenario: Status without JavaScript
- **WHEN** a client without JavaScript fetches a post page the API answers 404 for, and `/` while the API answers 500
- **THEN** the responses have status 404 and 500

### Requirement: Responses carry basic security headers
Every page response SHALL carry `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`, and SHALL NOT carry `X-Powered-By`.

#### Scenario: Home page headers
- **WHEN** a client fetches `/`
- **THEN** the response has both headers and no `X-Powered-By`

#### Scenario: Error response headers
- **WHEN** a client fetches a post page the API answers 404 for, and `/` while the API answers 500
- **THEN** the 404 and 500 responses have both headers and no `X-Powered-By`

### Requirement: Pages are rendered on the server
The list and post pages SHALL arrive as complete HTML: with JavaScript disabled, a visitor SHALL see the posts' titles (or dates, for untitled posts), dates, tags and body text, and the page's title and preview tags SHALL be in the first response.

#### Scenario: Server-rendered HTML
- **WHEN** a browser with JavaScript disabled opens `/posts/hello-world`
- **THEN** it shows the post's title as the `h1`, its date, tags and body text

#### Scenario: Untitled post without JavaScript
- **WHEN** a browser with JavaScript disabled opens the page of a post without a title
- **THEN** it shows the publication date as the `h1`, and the tags and body text

### Requirement: API data is cached briefly
Responses from the API SHALL be cached for 60 seconds on each server instance. A request after that window SHALL start a background refresh and MAY still get the cached content, as MAY other requests until the refresh succeeds; if it fails, the cached content SHALL go on being served. A published, changed or unpublished post therefore has no fixed time by which it shows its new state; normally it does within a request or two after the 60 seconds.

#### Scenario: Within the cache window
- **WHEN** a page whose API data nobody has requested yet is loaded twice within 60 seconds, and nothing else invalidated the cache
- **THEN** the API receives exactly one request for that data

### Requirement: An untitled post is named by its date
Wherever the site names a post that has no title (list link, page heading, `<title>`, `og:title`), it SHALL use the post's publication date, written and computed as in "Dates show the London calendar day", and SHALL NOT show that date a second time beside it. The site SHALL NOT make a title from the body.

#### Scenario: London day in the name
- **WHEN** a post without a title was published at `2026-06-30T23:30:00.000Z`
- **THEN** its list link, `h1`, `<title>` and `og:title` say "1 July 2026"
