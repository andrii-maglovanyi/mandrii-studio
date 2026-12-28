# Spec Delta

## Purpose

What visitors see at `mandrii.com`: the published posts as a paged list and as individual pages, rendered on the server from the public API so readers, search engines and link-preview crawlers get complete HTML.

## ADDED Requirements

### Requirement: The home page lists published posts
`/` SHALL show the first page of `GET /posts` as a list, newest first: for each post its title as a link to `/posts/{slug}`, its publication date and its tag names. The page SHALL have one `h1`. With no published posts it SHALL say there are no posts yet. Drafts SHALL never appear.

#### Scenario: Two published posts
- **WHEN** the API lists "Second post" published on 5 Jan 2027 and "First post" published on 1 Jan 2027
- **THEN** `/` responds 200 and shows "Second post" before "First post", each linking to its `/posts/{slug}`, with its date and tag names

#### Scenario: No posts
- **WHEN** the API returns no posts
- **THEN** `/` responds 200 and says there are no posts yet, with no "Older posts" link

### Requirement: The list pages through older posts
When the API's `nextCursor` is not null, the list SHALL end with an "Older posts" link to `/?cursor={nextCursor}`, and `/?cursor={c}` SHALL show the page the API returns for that cursor. On the last page there SHALL be no "Older posts" link. A cursor the API rejects SHALL get the 404 page.

#### Scenario: Next page
- **WHEN** the first page has a `nextCursor` and a visitor follows "Older posts"
- **THEN** the URL is `/?cursor={nextCursor}` and the page shows the next posts from the API

#### Scenario: Last page
- **WHEN** the API returns `nextCursor: null`
- **THEN** the page has no "Older posts" link

#### Scenario: Rejected cursor
- **WHEN** a visitor opens `/?cursor=not-a-cursor` and the API answers 400
- **THEN** the site responds 404 with the 404 page

### Requirement: A post page shows one published post
`/posts/{slug}` SHALL show the post the API returns for `GET /posts/{slug}`: its title as the page's only `h1`, its publication date, its tag names and its body rendered as Markdown. The page SHALL have a link back to `/`.

#### Scenario: Published post
- **WHEN** the API returns the post "Hello world" for the slug `hello-world`
- **THEN** `/posts/hello-world` responds 200 with "Hello world" as its `h1`, its date, its tags and its rendered body

#### Scenario: Unknown or unpublished post
- **WHEN** the API answers 404 for the slug, as it does for a draft, an unknown slug and a malformed one
- **THEN** the site responds 404 with the 404 page

### Requirement: Post bodies render as Markdown without raw HTML
A post body SHALL be rendered as CommonMark plus GitHub Flavored Markdown (tables, task lists, strikethrough, autolinks). Raw HTML in the body SHALL NOT be rendered, and links with a `javascript:` URL SHALL NOT become clickable scripts. Headings written as `#` SHALL render as `h2`, so the title stays the only `h1`.

#### Scenario: Markdown formatting
- **WHEN** a body holds `**bold**`, a `## Heading`, a list and a GFM table
- **THEN** the page shows bold text, an `h2`, a list and a table

#### Scenario: Raw HTML
- **WHEN** a body holds `<script>alert(1)</script>` and `<b>hi</b>`
- **THEN** the page contains no `script` or `b` element from the body, and no script from the body runs

#### Scenario: Script link
- **WHEN** a body holds `[click](javascript:alert(1))`
- **THEN** the rendered link has no `javascript:` URL

#### Scenario: Top-level heading
- **WHEN** a body holds `# Section`
- **THEN** "Section" renders as an `h2` and the page still has one `h1`

### Requirement: Pages carry their own title and preview tags
Every page SHALL have a `<title>` and `lang="en"`. A post page's `<title>` and `og:title` SHALL be the post's title, with `og:type` `article` and `article:published_time` set to `publishedAt`. The home page SHALL have the site's title.

#### Scenario: Post page tags
- **WHEN** a crawler fetches `/posts/hello-world` without running JavaScript
- **THEN** the HTML has `<title>` and `og:title` "Hello world", `og:type` `article`, and `article:published_time` equal to the post's `publishedAt`

#### Scenario: Unknown post title
- **WHEN** a crawler fetches a post page the API answers 404 for
- **THEN** the response is 404 and its title is not that of any post

### Requirement: API failures show an error page
When the API answers with a 5xx status, can't be reached, or returns a body that isn't the documented shape, the page SHALL respond with status 500 and an error page saying the page couldn't be loaded. It SHALL NOT show a partial list or post, and SHALL NOT show the error's message or stack.

#### Scenario: API returns 500
- **WHEN** the API answers `GET /posts` with 500
- **THEN** `/` responds 500 with the error page

#### Scenario: API unreachable
- **WHEN** the API doesn't accept connections
- **THEN** the page responds 500 with the error page and no technical detail

### Requirement: Pages are rendered on the server and cached briefly
The list and post pages SHALL arrive as complete HTML, with the posts' text in the first response. Responses from the API SHALL be cached and become eligible for background revalidation 60 seconds after they were fetched, so a published or changed post appears after the next request that follows that window.

#### Scenario: Server-rendered HTML
- **WHEN** a client fetches `/posts/hello-world` without running JavaScript
- **THEN** the response body contains the post's title and body text

#### Scenario: Within the cache window
- **WHEN** two requests for `/` arrive within 60 seconds and nothing else invalidated the cache
- **THEN** the API is called at most once for that page's data
