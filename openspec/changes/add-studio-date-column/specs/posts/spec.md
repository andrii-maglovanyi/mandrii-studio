## ADDED Requirements

### Requirement: Studio list date sort
Sorted by `date`, `GET /studio/posts` SHALL order each post by the date the studio shows for it: a published post by `publishedAt`, a draft by `updatedAt`, whether or not the draft was ever published. Drafts and published posts SHALL share one order, with equal dates in one fixed order, so paging stays exact.

#### Scenario: Newest by date, drafts and published mixed
- **WHEN** draft A was last updated on 3 Jan, published post B was published on 2 Jan and then edited on 4 Jan, and draft C was last updated on 1 Jan
- **AND** a client sends `GET /studio/posts`
- **THEN** `items` holds A, B, C

#### Scenario: Oldest by date
- **WHEN** the same posts exist and a client sends `GET /studio/posts?sort=date&order=asc`
- **THEN** `items` holds C, B, A

#### Scenario: Unpublished draft sorts by its update
- **WHEN** draft D was published on 1 Jan, unpublished on 5 Jan, and published post E was published on 3 Jan
- **AND** a client sends `GET /studio/posts?sort=date`
- **THEN** `items` holds D, E

#### Scenario: Paging by date
- **WHEN** two drafts were updated, and one post was published, at exactly the same time, and a client walks `GET /studio/posts?sort=date&limit=1`, and again with `order=asc`
- **THEN** in both walks each of the three appears on exactly one page

#### Scenario: Post deleted between pages by date
- **WHEN** a client has the `nextCursor` of a page sorted by date whose last item is post B, and B is then deleted
- **THEN** the next page starts with the post that followed B

#### Scenario: Bad date cursor
- **WHEN** a client sends `GET /studio/posts?sort=date` with a cursor of that list whose time is `null` or not a time
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

## MODIFIED Requirements

### Requirement: Studio list is paged
`GET /studio/posts` SHALL return at most `limit` items (default 20) and `nextCursor`: a string when more items follow, `null` when none do. Sending it back as `cursor`, with the same filters and sort, SHALL return the items that follow in the same order. In a walk through every page, a post that exists for the whole walk and isn't changed (its tags included), deleted, published or unpublished during it SHALL appear exactly once. Other posts may or may not appear.

#### Scenario: Default page size
- **WHEN** 25 drafts exist and a client sends `GET /studio/posts`
- **THEN** `items` holds the 20 last updated and `nextCursor` is a string
- **AND** sending it as `cursor` returns the other 5 with `nextCursor` null

#### Scenario: Smallest and largest page
- **WHEN** 101 posts exist and a client sends `GET /studio/posts?limit=1` and `GET /studio/posts?limit=100`
- **THEN** the responses hold 1 and 100 items, each with a `nextCursor` string

#### Scenario: Last page is full
- **WHEN** 4 posts exist and a client walks `GET /studio/posts?limit=2`
- **THEN** the second page holds 2 items and `nextCursor` null

#### Scenario: Same sort time
- **WHEN** two posts have exactly the same `updatedAt` and a client walks `GET /studio/posts?sort=updatedAt&limit=1`
- **THEN** each of the two appears on exactly one page

#### Scenario: Sort times within one millisecond
- **WHEN** two posts were updated at 10:00:00.123456 and 10:00:00.123457 and a client walks `GET /studio/posts?sort=updatedAt&limit=1`
- **THEN** each of the two appears on exactly one page

#### Scenario: Post deleted between pages
- **WHEN** a client has the `nextCursor` of a page whose last item is post B, and B is then deleted
- **THEN** the next page starts with the post that followed B

#### Scenario: Old default cursor
- **WHEN** a client sends `GET /studio/posts` with a cursor issued for `sort=updatedAt`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

### Requirement: Studio list sorting
`GET /studio/posts` SHALL accept `sort` (`date`, `updatedAt`, `createdAt`, `publishedAt` or `title`; default `date`) and `order` (`desc` or `asc`; default `desc`). Sorted by `publishedAt`, posts with `publishedAt` null SHALL come after all posts that have one, in both orders. Sorted by `title`, posts with `title` null SHALL come after all titled posts, in both orders. Posts with equal sort values SHALL keep one fixed order, so paging stays exact.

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
