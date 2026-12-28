# Spec Delta

## MODIFIED Requirements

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

### Requirement: Pages are rendered on the server
The list and post pages SHALL arrive as complete HTML: with JavaScript disabled, a visitor SHALL see the posts' titles (or dates, for untitled posts), dates, tags and body text, and the page's title and preview tags SHALL be in the first response.

#### Scenario: Server-rendered HTML
- **WHEN** a browser with JavaScript disabled opens `/posts/hello-world`
- **THEN** it shows the post's title as the `h1`, its date, tags and body text

#### Scenario: Untitled post without JavaScript
- **WHEN** a browser with JavaScript disabled opens the page of a post without a title
- **THEN** it shows the publication date as the `h1`, and the tags and body text

## ADDED Requirements

### Requirement: An untitled post is named by its date
Wherever the site names a post that has no title (list link, page heading, `<title>`, `og:title`), it SHALL use the post's publication date, written and computed as in "Dates show the London calendar day", and SHALL NOT show that date a second time beside it. The site SHALL NOT make a title from the body.

#### Scenario: London day in the name
- **WHEN** a post without a title was published at `2026-06-30T23:30:00.000Z`
- **THEN** its list link, `h1`, `<title>` and `og:title` say "1 July 2026"
