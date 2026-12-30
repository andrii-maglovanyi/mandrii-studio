# posts Specification

## Purpose

Lets the owner create, list, read, change and delete blog posts through the API, with each post addressed by a server-assigned id and identified publicly by a unique slug.

## Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title`, `slug`, `body`, `status`, `publishedAt` (ISO 8601 UTC timestamp, or null for a post never published), `tags` (an array of `{ slug, name }`) and `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). `status` SHALL be `"draft"` or `"published"`. Posts are created as drafts (see "Create a draft post") and published through `PUT /studio/posts/{id}/publication`.

#### Scenario: Post fields
- **WHEN** a client creates, reads or changes a post
- **THEN** the object contains exactly `id`, `title`, `slug`, `body`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`
- **AND** `status` is `"draft"` or `"published"`

#### Scenario: Untitled post
- **WHEN** a client reads a post that has no title
- **THEN** `title` is null, not missing and not an empty string

#### Scenario: New draft
- **WHEN** a client creates a post
- **THEN** the post has `publishedAt` null and `tags` as an empty array

#### Scenario: Published post is read
- **WHEN** a post with status `published` is in storage and a client sends `GET /studio/posts/{id}` for it
- **THEN** the API responds 200 with `status` `"published"` and a `publishedAt` time

#### Scenario: Tags are sorted
- **WHEN** a post carries the tags "apple", "Banana" and "cherry"
- **THEN** `tags` lists "apple", "Banana", "cherry": sorted by lowercase name, comparing characters by code point (names are unique ignoring case, so there are no ties)

#### Scenario: Tags on every route
- **WHEN** a post carries two tags and a client lists, reads or changes that post
- **THEN** each response shows both tags in `tags`

#### Scenario: Internal fields never leave the server
- **WHEN** storage holds a field outside the representation for a post, such as an internal note
- **AND** a client creates, lists, reads or changes that post
- **THEN** no response contains that field

### Requirement: Post field rules
`title` SHALL be null, or a string of 1 to 200 characters that is not only whitespace. `slug` SHALL be 1 to 100 characters of lowercase letters `a-z`, digits and single hyphens, not starting or ending with a hyphen. `body` SHALL be a string of at most 100 000 characters and MAY be empty. No field SHALL contain the NUL character (U+0000), which the database can't store.

#### Scenario: Valid fields
- **WHEN** a client sends `title` "Hello world", `slug` "hello-world" and `body` ""
- **THEN** the fields are accepted

#### Scenario: No title
- **WHEN** a client sends `title` null, `slug` "28-december" and `body` "Went to the sea."
- **THEN** the fields are accepted

#### Scenario: Invalid slug
- **WHEN** a client sends `slug` "Hello World" or "-hello" or "hello--world"
- **THEN** the API responds 400 with a problem+json body naming the `slug` field

#### Scenario: Blank title
- **WHEN** a client sends `title` "   " or ""
- **THEN** the API responds 400 with a problem+json body naming the `title` field, with a message saying it needs a visible character

#### Scenario: Title of the wrong type
- **WHEN** a client sends `title` 42
- **THEN** the API responds 400 with a problem+json body naming the `title` field once

#### Scenario: NUL character
- **WHEN** a client sends `POST /studio/posts` or `PATCH /studio/posts/{id}` with a `title` or `body` containing U+0000
- **THEN** the API responds 400 with a problem+json body naming that field
- **AND** no post is created or changed

### Requirement: Create a draft post
`POST /studio/posts` with a JSON body holding `body` and, optionally, `title` and `slug` SHALL create a post with `status` `"draft"` and respond 201 with the created post and a `Location` header of `/studio/posts/{id}`. A `title` that is omitted or null SHALL create a post without a title. A `slug` that is omitted SHALL be generated as "Generated slugs" says.

#### Scenario: Valid post is created
- **WHEN** a client sends `POST /studio/posts` with a valid `title`, `slug` and `body`
- **THEN** the API responds 201
- **AND** the body is the new post with `status` `"draft"` and `createdAt` equal to `updatedAt`
- **AND** the `Location` header is `/studio/posts/{id}` using the new post's `id`

#### Scenario: Post without a title
- **WHEN** a client sends `POST /studio/posts` with a valid `slug` and `body` and no `title`, and again with `title` null
- **THEN** the API responds 201 both times with `title` null

#### Scenario: Post without a slug
- **WHEN** a client sends `POST /studio/posts` with `title` "Hello world" and `body` "" and no `slug`
- **THEN** the API responds 201 with `slug` "hello-world"

#### Scenario: Required field missing
- **WHEN** a client sends `POST /studio/posts` without `body`
- **THEN** the API responds 400 with a problem+json body naming `body`
- **AND** no post is created

#### Scenario: Slug of the wrong form
- **WHEN** a client sends `POST /studio/posts` with `slug` null or ""
- **THEN** the API responds 400 with a problem+json body naming `slug`
- **AND** no post is created

#### Scenario: Unknown or read-only field sent
- **WHEN** a client sends `POST /studio/posts` with a field other than `title`, `slug` and `body`, such as `status` or `id`
- **THEN** the API responds 400 with a problem+json body
- **AND** no post is created

#### Scenario: Body is not valid JSON
- **WHEN** a client sends `POST /studio/posts` with a malformed JSON body
- **THEN** the API responds 400 with a problem+json body

### Requirement: Slugs are unique
No two posts SHALL share a slug. A create or change that would give a post the slug of another post SHALL be rejected with 409 and leave all posts unchanged.

#### Scenario: Duplicate slug on create
- **WHEN** a post with `slug` "hello-world" exists
- **AND** a client sends `POST /studio/posts` with `slug` "hello-world"
- **THEN** the API responds 409 with a problem+json body
- **AND** no post is created

#### Scenario: Duplicate slug on change
- **WHEN** posts with slugs "first" and "second" exist
- **AND** a client sends `PATCH` to the "second" post with `slug` "first"
- **THEN** the API responds 409 with a problem+json body
- **AND** the "second" post is unchanged

#### Scenario: Slug of a deleted post can be reused
- **WHEN** the post with `slug` "hello-world" has been deleted
- **AND** a client creates a post with `slug` "hello-world"
- **THEN** the API responds 201

#### Scenario: Two creates with the same slug at once
- **WHEN** two clients send `POST /studio/posts` with `slug` "hello-world" at the same time and no post has that slug
- **THEN** one gets 201 and the other gets 409 with a problem+json body
- **AND** exactly one post has that slug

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

### Requirement: Get one post
`GET /studio/posts/{id}` SHALL respond 200 with the post that has that id.

#### Scenario: Post exists
- **WHEN** a client sends `GET /studio/posts/{id}` for an existing post
- **THEN** the API responds 200 with that post

#### Scenario: Post does not exist
- **WHEN** a client sends `GET /studio/posts/{id}` with an id no post has, in any format
- **THEN** the API responds 404 with a problem+json body

### Requirement: Change a post
`PATCH /studio/posts/{id}` with a JSON body holding one or more of `title`, `slug` and `body` SHALL change only the fields sent, set `updatedAt` to the time of the change, and respond 200 with the updated post. `title` null SHALL remove the post's title. `id`, `status` and `createdAt` SHALL NOT change. The `slug` of a published post SHALL NOT change: a different slug gets 409.

#### Scenario: Only the sent field changes
- **WHEN** a client sends `PATCH /studio/posts/{id}` with only `title` "New title"
- **THEN** the API responds 200
- **AND** the post's `title` is "New title" while `slug` and `body` keep their previous values
- **AND** `updatedAt` is later than or equal to the previous `updatedAt` and `createdAt` is unchanged

#### Scenario: Title removed
- **WHEN** a client sends `PATCH /studio/posts/{id}` with `title` null for a post titled "Hello"
- **THEN** the API responds 200 with `title` null
- **AND** `GET /studio/posts/{id}` then returns `title` null

#### Scenario: Title added
- **WHEN** a client sends `PATCH /studio/posts/{id}` with `title` "Hello" for a post without a title
- **THEN** the API responds 200 with `title` "Hello"

#### Scenario: Title not sent
- **WHEN** a client sends `PATCH /studio/posts/{id}` with only `body` for a post without a title
- **THEN** the API responds 200 and `title` is still null

#### Scenario: Post keeps its own slug
- **WHEN** a client sends `PATCH /studio/posts/{id}` with the post's current `slug`
- **THEN** the API responds 200

#### Scenario: Post does not exist
- **WHEN** a client sends `PATCH /studio/posts/{id}` with an id no post has
- **THEN** the API responds 404 with a problem+json body

#### Scenario: Empty or invalid change
- **WHEN** a client sends `PATCH /studio/posts/{id}` with an empty object, an invalid field value (such as `slug` null or `body` null), or a field other than `title`, `slug` and `body`
- **THEN** the API responds 400 with a problem+json body
- **AND** the post is unchanged

#### Scenario: Slug of a published post
- **WHEN** a client sends `PATCH /studio/posts/{id}` with a different `slug` for a published post
- **THEN** the API responds 409 with a problem+json body
- **AND** the post is unchanged

#### Scenario: Other fields of a published post
- **WHEN** a client sends `PATCH /studio/posts/{id}` with a new `title` for a published post
- **THEN** the API responds 200 with the new title and the same `slug` and `publishedAt`

#### Scenario: Slug of an unpublished post
- **WHEN** a post was published and then unpublished, and a client sends `PATCH /studio/posts/{id}` with a new unused `slug`
- **THEN** the API responds 200 with the new slug

### Requirement: Delete a post
`DELETE /studio/posts/{id}` SHALL remove the post and respond 204 with no body.

#### Scenario: Post is deleted
- **WHEN** a client sends `DELETE /studio/posts/{id}` for an existing post
- **THEN** the API responds 204 with no body
- **AND** `GET /studio/posts/{id}` then responds 404 and `GET /studio/posts` no longer lists it

#### Scenario: Delete repeated
- **WHEN** a client sends `DELETE /studio/posts/{id}` a second time for the same post
- **THEN** the API responds 404 with a problem+json body

### Requirement: Posts survive restarts
Posts SHALL be stored in the database, so a post created through the API SHALL still be there after the API restarts. When the database doesn't answer, a posts request SHALL get a 500 problem+json response within 10 seconds instead of waiting longer. Once the database answers again, posts requests SHALL succeed without restarting the API.

#### Scenario: API restarts
- **WHEN** a client creates a post, the API stops, and a new API process starts
- **THEN** `GET /studio/posts/{id}` on the new process responds 200 with that post

#### Scenario: Database unreachable
- **WHEN** the database stops answering and a client sends `GET /studio/posts`
- **THEN** the API responds 500 with a problem+json body within 10 seconds of the request

#### Scenario: Query takes too long
- **WHEN** a database query for a posts request runs longer than 5 seconds
- **THEN** the query is cancelled and the API responds 500 with a problem+json body

#### Scenario: Database comes back
- **WHEN** the database restarts while the API is running, dropping the API's open connections
- **AND** a client sends `GET /studio/posts` after the database accepts connections again
- **THEN** the API responds 200

### Requirement: Stored post rules
The database SHALL enforce the post field rules (title, slug and body limits, and unique slugs) and SHALL reject any `status` other than `draft` or `published`. A post's title MAY be NULL. A post with status `published` SHALL have a `published_at` time. A draft MAY keep a `published_at` from an earlier publication.

#### Scenario: Published without a date
- **WHEN** a post with status `published` and no `published_at` is written to the database
- **THEN** the database rejects it

#### Scenario: Published with a date
- **WHEN** a post with status `published` and a `published_at` time is written to the database
- **THEN** it is stored

#### Scenario: Draft keeps its old date
- **WHEN** a published post is set back to `draft` and keeps its `published_at`
- **THEN** the database accepts the change

#### Scenario: Unknown status
- **WHEN** a post with status `archived` is written to the database
- **THEN** the database rejects it

#### Scenario: Rule broken outside the API
- **WHEN** a post with slug "Hello World", a blank or empty title or a 100 001-character body is written to the database directly
- **THEN** the database rejects it

#### Scenario: Valid values pass the database rules
- **WHEN** a post with title "Hello", which has no letter S, slug "hello" and an empty body is written to the database directly
- **THEN** it is stored

#### Scenario: Untitled post stored
- **WHEN** a post with a NULL title is written to the database directly
- **THEN** it is stored

### Requirement: A post body is Markdown source
A post's `body` SHALL be Markdown source (CommonMark plus GitHub Flavored Markdown). The API SHALL store and return it exactly as sent, on the owner routes and the public routes, without rendering, escaping or trimming it; how it is displayed is the client's concern (the public site's rules are in the `public-site` capability).

#### Scenario: Markdown stored unchanged
- **WHEN** a client creates a post whose body is `# Title\n\n**bold** <b>raw</b>`
- **THEN** `GET /studio/posts/{id}` returns that exact string as `body`

#### Scenario: Surrounding whitespace kept
- **WHEN** a client creates a post whose body starts and ends with blank lines
- **THEN** the returned `body` keeps them

#### Scenario: Public read unchanged
- **WHEN** that post is published and read with `GET /posts/{slug}`
- **THEN** its `body` is the exact string that was sent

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

### Requirement: Studio list filters
`GET /studio/posts` SHALL accept `status` (`draft` or `published`) to list only posts with that status, and `tag` (a tag slug) to list only posts carrying that tag. When both are sent, a post SHALL match both. A well-formed tag slug that no post carries SHALL give 200 with an empty `items`.

#### Scenario: Only drafts
- **WHEN** two posts are drafts and one is published
- **AND** a client sends `GET /studio/posts?status=draft`
- **THEN** `items` holds the two drafts only

#### Scenario: Unpublished post is a draft
- **WHEN** a post was published and then unpublished
- **THEN** `GET /studio/posts?status=draft` lists it and `GET /studio/posts?status=published` doesn't

#### Scenario: Posts with a tag
- **WHEN** a draft and a published post carry the tag "go" and a third post doesn't
- **AND** a client sends `GET /studio/posts?tag=go`
- **THEN** `items` holds the two posts with the tag, drafts included

#### Scenario: Both filters
- **WHEN** a draft and a published post carry the tag "go"
- **AND** a client sends `GET /studio/posts?status=published&tag=go`
- **THEN** `items` holds only the published post

#### Scenario: Tag no post carries
- **WHEN** no post carries the tag "rust"
- **AND** a client sends `GET /studio/posts?tag=rust`
- **THEN** the API responds 200 with `items` as an empty array and `nextCursor` null

#### Scenario: Filters across pages
- **WHEN** 3 drafts and 2 published posts exist and a client walks `GET /studio/posts?status=draft&limit=2`
- **THEN** the pages hold the 3 drafts, each once, and no published post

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

### Requirement: Studio list filter and sort values are checked
`status`, `sort` and `order` SHALL be one of their listed values, and `tag` SHALL be a well-formed tag slug. Any other value, a parameter sent twice, or an unknown query parameter SHALL get 400 with a problem+json body whose `errors` name the parameter.

#### Scenario: Bad filter or sort value
- **WHEN** a client sends `GET /studio/posts` with `status=archived`, `tag=Not A Slug`, `sort=status` or `order=up`
- **THEN** the API responds 400 with a problem+json body whose `errors` name that parameter

#### Scenario: Unknown or repeated parameter
- **WHEN** a client sends `GET /studio/posts?page=2` or `GET /studio/posts?status=draft&status=published`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `page` or `status`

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

### Requirement: Studio search ignores case and stress marks only
Search SHALL ignore upper and lower case, SHALL ignore U+0301 and U+0300 where they stay separate combining characters after NFC normalisation (stress on a Cyrillic vowel), and SHALL treat `'`, `’` and `ʼ` as one. Other differences count: і/ї, г/ґ, е/є, и/й and e/é SHALL NOT match. A letter SHALL match whether stored as one character or as a letter plus a combining mark. A word of stress marks only SHALL match no post.

#### Scenario: Case
- **WHEN** a post's title is "Їжак у Києві"
- **THEN** `GET /studio/posts?q=їжак` and `GET /studio/posts?q=КИЄВІ` list it

#### Scenario: Case with a letter that changes length
- **WHEN** a post's title is "Straße"
- **THEN** `GET /studio/posts?q=STRASSE` and `GET /studio/posts?q=straße` list it

#### Scenario: Ukrainian letters stay distinct
- **WHEN** post A holds "їжак", post B holds "ґанок", post C holds "єнот" and post D holds "йти"
- **THEN** `q=іжак` lists none of them, `q=ганок` lists none, `q=енот` lists none, and `q=ити` lists none
- **AND** `q=їжак`, `q=ґанок`, `q=єнот` and `q=йти` each list their post

#### Scenario: Apostrophes match each other
- **WHEN** post A holds "м'ята" (U+0027), post B holds "м’ята" (U+2019) and post C holds "мʼята" (U+02BC)
- **THEN** `q` set to any of the three spellings lists A, B and C

#### Scenario: Apostrophe is not dropped
- **WHEN** a post holds "м'ята" and another holds "мята"
- **THEN** `GET /studio/posts?q=м'ята` lists the first only

#### Scenario: Decomposed letter
- **WHEN** a post's body holds "ї" stored as "і" followed by U+0308 (combining diaeresis)
- **THEN** `q=ї` lists the post and `q=і` doesn't

#### Scenario: Stress marks are ignored
- **WHEN** a post holds "за́мок" (а followed by U+0301) and another holds "замок"
- **THEN** `q=за`, `q=замок`, `q=за́мок` and `q=замо̀к` (о followed by U+0300) each list both posts

#### Scenario: Accent typed as a separate mark
- **WHEN** a post holds "café" written as "cafe" followed by U+0301, and another holds "cafe"
- **THEN** `q=café` lists the first only and `q=cafe` the second only

#### Scenario: Word of stress marks only
- **WHEN** a post holds "sea" and a client sends `q=%CC%81` (U+0301 alone) or `q=sea%20%CC%81`
- **THEN** `items` is empty

#### Scenario: Accents count
- **WHEN** a post holds "café" and another holds "cafe"
- **THEN** `GET /studio/posts?q=café` lists the first only

### Requirement: Studio search value is checked
`q` SHALL be 1 to 100 characters with at least one character that isn't whitespace, and SHALL NOT contain NUL (U+0000). An empty or blank `q`, a longer one, one with NUL, or `q` sent twice SHALL get 400 with a problem+json body whose `errors` name `q` with one readable message.

#### Scenario: Longest search
- **WHEN** a client sends `q` of 100 characters, such as 100 "ї"
- **THEN** the API responds 200

#### Scenario: Bad search value
- **WHEN** a client sends `GET /studio/posts` with `q=`, `q=%20%20`, `q` of 101 characters, `q=a%00b` or `q=sea&q=trip`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `q` with the message "must be 1 to 100 characters with a visible character and no NUL (U+0000) character"

### Requirement: Post counts per status
`GET /studio/posts/counts` SHALL respond 200 with `draft` and `published`: the number of posts with each status, zero when there are none. It SHALL accept the optional `tag` and `q` of `GET /studio/posts`, with the same meaning, and then count only the posts that match them. Without them it SHALL count every post.

#### Scenario: Totals
- **WHEN** 3 posts are drafts and 2 are published
- **AND** a client sends `GET /studio/posts/counts`
- **THEN** the API responds 200 with exactly `{ "draft": 3, "published": 2 }`

#### Scenario: No posts
- **WHEN** no posts exist and a client sends `GET /studio/posts/counts`
- **THEN** the API responds 200 with `{ "draft": 0, "published": 0 }`

#### Scenario: Unpublished post counts as a draft
- **WHEN** a post was published and then unpublished
- **THEN** it is counted in `draft`, not in `published`

#### Scenario: Counts for a search and a tag
- **WHEN** a draft and a published post hold "sea" and carry the tag "travel", a published post holds "sea" without the tag, and a draft holds neither
- **THEN** `GET /studio/posts/counts?q=sea` gives `{ "draft": 1, "published": 2 }`
- **AND** `GET /studio/posts/counts?q=sea&tag=travel` gives `{ "draft": 1, "published": 1 }`

#### Scenario: Counts agree with the list
- **WHEN** a client sends `GET /studio/posts/counts?q=sea` and walks `GET /studio/posts?q=sea&status=draft` with nothing changed in between
- **THEN** the walk lists as many posts as `draft` says

### Requirement: Post counts parameters are checked
`tag` and `q` on `GET /studio/posts/counts` SHALL follow the same rules and messages as on `GET /studio/posts`. Any other query parameter, including `status`, `limit`, `cursor`, `sort` and `order`, and a parameter sent twice SHALL get 400 with a problem+json body whose `errors` name the parameter.

#### Scenario: Bad value
- **WHEN** a client sends `GET /studio/posts/counts?tag=Not%20A%20Slug` or `GET /studio/posts/counts?q=`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `tag` or `q`

#### Scenario: Repeated parameter
- **WHEN** a client sends `GET /studio/posts/counts?q=sea&q=trip` or `GET /studio/posts/counts?tag=go&tag=rust`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `q` or `tag`

#### Scenario: Parameter the counts don't take
- **WHEN** a client sends `GET /studio/posts/counts?status=draft` or `GET /studio/posts/counts?limit=5`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `status` or `limit`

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

### Requirement: Generated slugs
A create without `slug` SHALL take the slug of the title by the tag slug rules ("Tag slugs and matching"), or, when the post has no title or its slug would be empty, the `Europe/London` date on which the API received the request, as `30-december-2026`. A base kept short enough for a suffix SHALL get `-2`, `-3`, and so on when taken, so the create succeeds. A slug the client sends SHALL get no suffix.

#### Scenario: Title gives the slug
- **WHEN** a client creates a post with `title` "Café au lait" and no `slug`
- **THEN** the post's slug is `cafe-au-lait`

#### Scenario: No title
- **WHEN** the API receives a create with no `title` and no `slug` at 23:30 UTC on 30 June 2027
- **THEN** the post's slug is `1-july-2027`, the London date

#### Scenario: Title without ASCII letters
- **WHEN** a client creates a post with `title` "Київ" and no `slug` on 30 December 2026
- **THEN** the post's slug is `30-december-2026`

#### Scenario: Taken slug gets a suffix
- **WHEN** posts with slugs `hello` and `hello-2` exist and a client creates a post with `title` "Hello" and no `slug`
- **THEN** the API responds 201 with slug `hello-3`

#### Scenario: Long title
- **WHEN** a post has the slug made from a 200-character title, and a client creates another post with the same title and no `slug`
- **THEN** the new slug is at most 100 characters, ends in `-2`, and has no hyphen before the suffix's hyphen

#### Scenario: Sent slug is taken
- **WHEN** a post with slug `hello` exists and a client creates a post with `slug` `hello`
- **THEN** the API responds 409 and no post is created

### Requirement: A generated slug taken by another create
When another create takes the chosen slug first, the API SHALL choose again, at most five times in all. When every try is taken, it SHALL respond 409 with a problem saying no free slug was found, not that a slug was taken.

#### Scenario: Two creates at once
- **WHEN** two clients create a post with `title` "Hello" and no `slug` at the same time and no post has a slug starting with `hello`
- **THEN** both get 201, one with `hello` and the other with `hello-2`

#### Scenario: No free slug found
- **WHEN** a create with no `slug` finds its chosen slug taken by another create on every one of its five tries
- **THEN** the API responds 409 with the detail "Couldn't choose a free slug for the post. Try again."
- **AND** no post is created
