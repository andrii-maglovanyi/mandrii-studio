# Spec Delta

## MODIFIED Requirements

### Requirement: The post list shows every post
`/` SHALL show one page of `GET /studio/posts` as a list, in the API's order. For each post it SHALL show its display title (the API's `displayTitle`) as a link to `/posts/{id}`, its status in words ("Draft" or "Published"), its tag names and the date the list is sorted by. A post without a title SHALL show its display title in the muted text colour, and the link's accessible name SHALL start with "Untitled:". The page SHALL have one `h1`. Drafts and published posts SHALL both appear.

#### Scenario: Drafts and published posts
- **WHEN** the API lists a draft "Plans" updated on 28 Dec 2026 and a published "Hello" updated on 27 Dec 2026
- **THEN** `/` responds 200 and shows "Plans" before "Hello", each linking to `/posts/{id}`, with "Draft" and "Published", their tag names and their update dates

#### Scenario: Untitled post
- **WHEN** the API lists a post with `title` null and `displayTitle` "Went to the sea today", and a post titled "Hello"
- **THEN** the untitled post's link shows "Went to the sea today" in the muted colour and is announced as "Untitled: Went to the sea today"
- **AND** "Hello" shows in the normal title colour with no "Untitled:" in its name

#### Scenario: API fails
- **WHEN** the API answers `GET /studio/posts` with 500
- **THEN** `/` responds 500 with the error page
