# Spec Delta

## MODIFIED Requirements

### Requirement: The post list shows every post
`/` SHALL show one page of `GET /studio/posts` as a list, in the API's order. For each post it SHALL show its title as a link to `/posts/{id}`, its status in words ("Draft" or "Published"), its tag names and the date the list is sorted by. A post without a title SHALL show the link as in "Untitled posts stand out in the list". The page SHALL have one `h1`. Drafts and published posts SHALL both appear.

#### Scenario: Drafts and published posts
- **WHEN** the API lists a draft "Plans" updated on 28 Dec 2026 and a published "Hello" updated on 27 Dec 2026
- **THEN** `/` responds 200 and shows "Plans" before "Hello", each linking to `/posts/{id}`, with "Draft" and "Published", their tag names and their update dates

#### Scenario: API fails
- **WHEN** the API answers `GET /studio/posts` with 500
- **THEN** `/` responds 500 with the error page

### Requirement: The list works without JavaScript and on phones
The list, its form, its tag links and its paging links SHALL work with JavaScript turned off. At 375 CSS pixels wide the page SHALL not scroll sideways and SHALL show every post's title (or, for an untitled post, its date and slug), status, tags and date.

#### Scenario: No JavaScript
- **WHEN** the owner sends the form and follows a tag and "Next page" with JavaScript turned off
- **THEN** each page shows the posts the API returned for those choices

#### Scenario: Phone width
- **WHEN** the list with a long title, an untitled post with a 100-character slug and several tags is shown 375 CSS pixels wide
- **THEN** the page is no wider than the screen, and each post's title or date and slug, status, tags and date are visible

## ADDED Requirements

### Requirement: Untitled posts stand out in the list
A post without a title SHALL show as its link text its publication date, or its creation date when never published, as day, month name and year (`27 December 2026`) in the `Europe/London` time zone. The link SHALL be in italics and the muted text colour, so it differs from a title by more than colour, its accessible name SHALL start with "Untitled:", and the post's slug SHALL follow it in muted text.

#### Scenario: Untitled draft
- **WHEN** the API lists a draft with `title` null, `publishedAt` null, `createdAt` `2026-12-27T23:30:00.000Z` and slug `sea-walk`, and a post titled "Hello"
- **THEN** the draft's link reads "27 December 2026" in italics and the muted colour, is announced as "Untitled: 27 December 2026", and is followed by `sea-walk`
- **AND** "Hello" shows upright in the normal title colour, with no "Untitled:" in its name and no slug

#### Scenario: Untitled post once published
- **WHEN** the API lists a post with `title` null, `createdAt` on 1 January 2027 and `publishedAt` on 5 January 2027
- **THEN** its link reads "5 January 2027"
