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

### Requirement: List posts
`GET /studio/posts` SHALL respond 200 with `items` and `nextCursor`. `items` SHALL hold posts of every status, drafts included, as summaries holding every post field except `body`, newest first by the studio date (a published post's publication, a draft's last update) unless the client chooses another order. Paging SHALL follow "Studio list is paged".

#### Scenario: Posts exist
- **WHEN** posts A, B and C were created in that order, and A was then changed
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` holding A, C, B
- **AND** `nextCursor` is null

#### Scenario: List item fields
- **WHEN** a client sends `GET /studio/posts` and a post is listed
- **THEN** its item contains exactly `id`, `title`, `slug`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`, with the same values `GET /studio/posts/{id}` returns

#### Scenario: Untitled post in the list
- **WHEN** a post has no title
- **THEN** its item has `title` null, as `GET /studio/posts/{id}` has

#### Scenario: Drafts and published posts
- **WHEN** one post is a draft and another is published
- **THEN** `GET /studio/posts` lists both

#### Scenario: No posts
- **WHEN** no posts exist
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` as an empty array and `nextCursor` null

### Requirement: Studio list paging parameters are checked
`limit` SHALL be a whole number from 1 to 100 in digits with no leading zero. `cursor` SHALL be a well-formed cursor issued by `GET /studio/posts` with the same `status`, `tag`, `q`, `sort` and `order`. Any other value SHALL get 400 with a problem+json body whose `errors` name the parameter.

#### Scenario: Bad limit
- **WHEN** a client sends `GET /studio/posts` with `limit` set to `0`, `101`, `010` or `abc`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `limit`

#### Scenario: Malformed cursor
- **WHEN** a client sends `GET /studio/posts?cursor=abc` or an empty `cursor`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Cursor from another query
- **WHEN** a client has a `nextCursor` from `GET /studio/posts?status=draft`
- **AND** sends it to `GET /studio/posts`, `GET /studio/posts?status=published` or `GET /studio/posts?status=draft&sort=createdAt`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Cursor from another search
- **WHEN** a client has a `nextCursor` from `GET /studio/posts?q=sea`
- **AND** sends it to `GET /studio/posts`, `GET /studio/posts?q=trip` or `GET /studio/posts?q=Sea`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Cursor without a search sent with one
- **WHEN** a client has a `nextCursor` from `GET /studio/posts`
- **AND** sends it to `GET /studio/posts?q=sea`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

#### Scenario: Defaults are the same query
- **WHEN** a client has a `nextCursor` from `GET /studio/posts`
- **AND** sends it to `GET /studio/posts?sort=date&order=desc`
- **THEN** the API responds 200 with the next page

#### Scenario: Cursor from a public list
- **WHEN** a client sends a `nextCursor` from `GET /posts` to `GET /studio/posts`, or one from `GET /studio/posts` to `GET /posts`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`

### Requirement: Studio list search
`GET /studio/posts` SHALL accept `q` to list only posts that match it. `q` is split at whitespace into words, and a post SHALL match when every word appears in its title or its body, anywhere, including inside a longer word. Words may be found in different fields. Results SHALL keep the chosen sort and paging. `q` SHALL combine with `status` and `tag`: a post must match all of them.

#### Scenario: Word in the title or the body
- **WHEN** post A has the title "Trip to the sea", post B has "sea" only in its body, and post C has neither
- **AND** a client sends `GET /studio/posts?q=sea`
- **THEN** `items` holds A and B, newest first by the studio date, and not C

#### Scenario: Part of a word
- **WHEN** a post's body holds "містом" and a client sends `GET /studio/posts?q=міст`
- **THEN** `items` holds the post

#### Scenario: Every word must appear
- **WHEN** post A holds "sea" in its title and "trip" in its body, and post B holds only "sea"
- **AND** a client sends `GET /studio/posts?q=sea%20trip`
- **THEN** `items` holds A only

#### Scenario: Words in any order
- **WHEN** a post's body holds "trip to the sea"
- **THEN** `GET /studio/posts?q=sea%20trip` lists it

#### Scenario: Words split at any whitespace
- **WHEN** post A holds "sea" in its title and "trip" in its body, and post B holds only "sea"
- **AND** a client sends `GET /studio/posts?q=sea%09%20%20trip` (a tab and two spaces between the words)
- **THEN** `items` holds A only

#### Scenario: Repeated word
- **WHEN** a post holds "sea" once
- **THEN** `GET /studio/posts?q=sea%20sea` lists it

#### Scenario: Untitled post
- **WHEN** a post has no title and its body holds "sea"
- **THEN** `GET /studio/posts?q=sea` lists it

#### Scenario: No match
- **WHEN** no post holds "rust" and a client sends `GET /studio/posts?q=rust`
- **THEN** the API responds 200 with `items` as an empty array and `nextCursor` null

#### Scenario: With the other filters
- **WHEN** a draft and a published post both hold "sea" and carry the tag "travel", and another published post holds "sea" without the tag
- **AND** a client sends `GET /studio/posts?q=sea&status=published&tag=travel`
- **THEN** `items` holds only the published post with the tag

#### Scenario: Search across pages
- **WHEN** 3 posts hold "sea" and 2 don't, and a client walks `GET /studio/posts?q=sea&limit=2`
- **THEN** the pages hold the 3 matching posts, each once, and no other post

#### Scenario: Search characters are not wildcards
- **WHEN** post A holds "50% off" and post B holds "50 off", and post C holds "a_b" and post D holds "axb"
- **THEN** `GET /studio/posts?q=50%25` lists A and not B, and `GET /studio/posts?q=a_b` lists C and not D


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
