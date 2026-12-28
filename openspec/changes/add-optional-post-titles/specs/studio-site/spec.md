# Spec Delta

## MODIFIED Requirements

### Requirement: The post list shows every post
`/` SHALL show one page of `GET /studio/posts` as a list, in the API's order. For each post it SHALL show its display title (the API's `displayTitle`) as a link to `/posts/{id}`, its status in words ("Draft" or "Published"), its tag names and the date the list is sorted by. The page SHALL have one `h1`. Drafts and published posts SHALL both appear.

#### Scenario: Drafts and published posts
- **WHEN** the API lists a draft "Plans" updated on 28 Dec 2026 and a published "Hello" updated on 27 Dec 2026
- **THEN** `/` responds 200 and shows "Plans" before "Hello", each linking to `/posts/{id}`, with "Draft" and "Published", their tag names and their update dates

#### Scenario: API fails
- **WHEN** the API answers `GET /studio/posts` with 500
- **THEN** `/` responds 500 with the error page

### Requirement: The list works without JavaScript and on phones
The list, its form, its tag links and its paging links SHALL work with JavaScript turned off. At 375 CSS pixels wide the page SHALL not scroll sideways and SHALL show every post's display title, status, tags and date.

#### Scenario: No JavaScript
- **WHEN** the owner sends the form and follows a tag and "Next page" with JavaScript turned off
- **THEN** each page shows the posts the API returned for those choices

#### Scenario: Phone width
- **WHEN** the list with a long title, a long untitled post's display title and several tags is shown 375 CSS pixels wide
- **THEN** the page is no wider than the screen, and each post's display title, status, tags and date are visible

## ADDED Requirements

### Requirement: Untitled posts stand out in the list
A post without a title SHALL show its display title in italics and the muted text colour, so it differs by more than colour, and its link's accessible name SHALL start with "Untitled:".

#### Scenario: Untitled post
- **WHEN** the API lists a post with `title` null and `displayTitle` "Went to the sea today", and a post titled "Hello"
- **THEN** the untitled post's link shows "Went to the sea today" in italics and the muted colour, and is announced as "Untitled: Went to the sea today"
- **AND** "Hello" shows upright in the normal title colour, with no "Untitled:" in its name
