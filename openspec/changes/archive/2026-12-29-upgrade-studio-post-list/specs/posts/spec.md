# Spec Delta

## MODIFIED Requirements

### Requirement: Studio list sorting
`GET /studio/posts` SHALL accept `sort` (`updatedAt`, `createdAt`, `publishedAt` or `title`; default `updatedAt`) and `order` (`desc` or `asc`; default `desc`). Sorted by `publishedAt`, posts with `publishedAt` null SHALL come after all posts that have one, in both orders. Sorted by `title`, posts with `title` null SHALL come after all titled posts, in both orders. Posts with equal sort values SHALL keep one fixed order, so paging stays exact.

#### Scenario: Oldest created first
- **WHEN** posts A, B and C were created in that order, and A was then changed
- **AND** a client sends `GET /studio/posts?sort=createdAt&order=asc`
- **THEN** `items` holds A, B, C

#### Scenario: Newest published first
- **WHEN** post A was published on 1 Jan, post B on 5 Jan, and post C was never published
- **AND** a client sends `GET /studio/posts?sort=publishedAt`
- **THEN** `items` holds B, A, C

#### Scenario: Oldest published first
- **WHEN** post A was published on 1 Jan, post B on 5 Jan, and post C was never published
- **AND** a client sends `GET /studio/posts?sort=publishedAt&order=asc`
- **THEN** `items` holds A, B, C

#### Scenario: Unpublished post keeps its date
- **WHEN** a post was published on 1 Jan and then unpublished
- **THEN** `GET /studio/posts?sort=publishedAt` places it by 1 Jan, not with the posts never published

#### Scenario: Paging through posts never published
- **WHEN** 1 post is published and 3 were never published, and a client walks `GET /studio/posts?sort=publishedAt&limit=1`, and again with `order=asc`
- **THEN** in both walks the first page holds the published post, the next three pages hold one never-published post each, and every post appears once

#### Scenario: Untitled posts last
- **WHEN** posts "Абетка" and "Яблуко" have titles and two posts have `title` null
- **AND** a client walks `GET /studio/posts?sort=title&limit=1`, and again with `order=asc`
- **THEN** in both walks the two untitled posts are on the last two pages, and every post appears once

#### Scenario: Same title
- **WHEN** two posts are both titled "Нотатки" and a client walks `GET /studio/posts?sort=title&limit=1`
- **THEN** each of the two appears on exactly one page

#### Scenario: Titled post deleted between pages
- **WHEN** a client has the `nextCursor` of a page sorted by title whose last item is post B, and B is then deleted
- **THEN** the next page starts with the post that followed B

### Requirement: Studio list filter and sort values are checked
`status`, `sort` and `order` SHALL be one of their listed values, and `tag` SHALL be a well-formed tag slug. Any other value, a parameter sent twice, or an unknown query parameter SHALL get 400 with a problem+json body whose `errors` name the parameter.

#### Scenario: Bad filter or sort value
- **WHEN** a client sends `GET /studio/posts` with `status=archived`, `tag=Not A Slug`, `sort=status` or `order=up`
- **THEN** the API responds 400 with a problem+json body whose `errors` name that parameter

#### Scenario: Unknown or repeated parameter
- **WHEN** a client sends `GET /studio/posts?page=2` or `GET /studio/posts?status=draft&status=published`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `page` or `status`

## ADDED Requirements

### Requirement: Studio title sort is alphabetical
Sorted by `title`, `GET /studio/posts` SHALL order titles alphabetically for Ukrainian: Cyrillic before Latin, Ukrainian letter order (`г` before `ґ`, `е` before `є`, `и` before `і` before `ї`), case ignored except to break ties between otherwise equal titles. Paging SHALL follow the same order.

#### Scenario: Titles A to Z
- **WHEN** posts are titled "Ґанок", "гора", "Єнот", "Ера", "Іграшка", "Ирій", "Banana" and "apple"
- **AND** a client sends `GET /studio/posts?sort=title&order=asc`
- **THEN** `items` holds "гора", "Ґанок", "Ера", "Єнот", "Ирій", "Іграшка", "apple", "Banana"

#### Scenario: Titles Z to A
- **WHEN** posts are titled "Абетка", "Яблуко" and "Zebra"
- **AND** a client sends `GET /studio/posts?sort=title`
- **THEN** `items` holds "Zebra", "Яблуко", "Абетка"

#### Scenario: Alphabetical across pages
- **WHEN** posts are titled "гора", "Ґанок", "Ера", "Єнот", "apple" and "Абетка"
- **AND** a client walks `GET /studio/posts?sort=title&limit=1`, and again with `order=asc`
- **THEN** the asc walk gives "Абетка", "гора", "Ґанок", "Ера", "Єнот", "apple", the desc walk the reverse, and every post appears once

### Requirement: Studio cursor length
A cursor issued by `GET /studio/posts` SHALL be at most 2,048 characters for any post the API accepts, and `GET /studio/posts` SHALL accept cursors up to that length. Cursors for `GET /posts` and `GET /tags/{slug}/posts` SHALL keep their limit of 400 characters.

#### Scenario: Longest title in a cursor
- **WHEN** a page sorted by title, with a 100-character `tag` and a 100-character `q`, ends with a post whose title is 200 emoji, or 200 `U+0001` characters (escaped in the cursor's JSON)
- **AND** a client sends its `nextCursor` with the same query
- **THEN** the API responds 200 with the next page

#### Scenario: Studio cursor too long
- **WHEN** a client sends `GET /studio/posts` with a `cursor` of 2,049 characters
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Public cursor limit unchanged
- **WHEN** a client sends `GET /posts` with a `cursor` of 401 characters
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`
