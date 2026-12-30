# Spec Delta

## MODIFIED Requirements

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

### Requirement: Studio navigation
At 1024 CSS pixels and wider, every studio page SHALL show the studio's sections as links in a vertical rail at the left edge, each with an icon and a label, the current one marked; the studio's mark at its top SHALL NOT be a link, and the Theme menu's button, labelled "Theme", SHALL be at its foot, outside the section navigation. The only section is Posts (`/` and the editor), so narrower screens SHALL show no section navigation.

#### Scenario: Rail on a laptop
- **WHEN** `/` is shown 1280 CSS pixels wide
- **THEN** a navigation landmark at the left holds a "Posts" link to `/` with an icon, marked with `aria-current="page"`, and no other link, and the "Theme: System" button is at the bottom of the rail

#### Scenario: Rail in the editor
- **WHEN** `/posts/new` or `/posts/{id}` is shown 1280 CSS pixels wide
- **THEN** the rail's "Posts" link is marked as the current section with `aria-current="true"` and its orange tile, not with `aria-current="page"`

#### Scenario: Navigation on the 404 page
- **WHEN** the owner opens an address the studio doesn't have, 1280 CSS pixels wide
- **THEN** the 404 page shows the same rail, with no section marked as current

#### Scenario: No navigation bar on a phone
- **WHEN** `/` is shown 375 CSS pixels wide
- **THEN** the page has no section navigation, the "Posts" heading is at the top, and the only controls beside it are the New post button and the Theme button, at the end of its row

## ADDED Requirements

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
An address the studio doesn't have, or a post the API doesn't have, SHALL get status 404 with a page that links to the list. An API failure, an API answer the studio can't use, or a missing API address SHALL get status 500 with an error page that links to the list. Neither page SHALL show anything from the API's error or a stack trace.

#### Scenario: Address the studio doesn't have
- **WHEN** the owner opens `/drafts`
- **THEN** the studio responds 404 with the 404 page, which links to `/`

#### Scenario: Error details stay hidden
- **WHEN** the API answers 500 with a problem `detail`
- **THEN** the studio's 500 response contains neither that detail nor a stack trace

### Requirement: New post button
The list SHALL offer a "New post" link to `/posts/new`. From 1024 CSS pixels it SHALL be the page's primary button at the right of the heading row, labelled "New post", on the orange accent with a label contrast of at least 4.5:1. Narrower, it SHALL be a 44 by 44 CSS pixel orange button with a "+" icon, named "New post", in the heading row before the Theme button.

#### Scenario: Laptop
- **WHEN** `/` is shown 1280 CSS pixels wide, in light and in dark
- **THEN** a link labelled "New post" is at the right end of the "Posts" heading row, its text has a contrast of at least 4.5:1 with its background, and following it opens `/posts/new`

#### Scenario: Phone
- **WHEN** `/` is shown 375 CSS pixels wide
- **THEN** a link named "New post" with a "+" icon, at least 44 by 44 CSS pixels, is in the heading row before the Theme button, and the page doesn't scroll sideways

#### Scenario: Empty list
- **WHEN** the API lists no posts
- **THEN** the New post button is still shown

## REMOVED Requirements

### Requirement: The post list shows every post
**Reason**: Titles become links to the editor, so the scenario "Titles are not links yet" no longer holds.
**Migration**: Replaced by "The post list links every post", which keeps every other rule and scenario.

### Requirement: 404 and error pages
**Reason**: `/posts/{id}` is no longer a 404 for an existing post, so the scenario "Post link before the editor exists" no longer holds.
**Migration**: Replaced by "Not-found and error pages", which keeps every other rule and scenario and adds a post the API doesn't have.
