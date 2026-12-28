# Spec Delta

## MODIFIED Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title` (or null), `displayTitle`, `slug`, `body`, `status`, `publishedAt` (ISO 8601 UTC timestamp, or null for a post never published), `tags` (an array of `{ slug, name }`) and `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). `status` SHALL be `"draft"` or `"published"`. Posts are created as drafts (see "Create a draft post") and published through `PUT /studio/posts/{id}/publication`.

#### Scenario: Post fields
- **WHEN** a client creates, reads or changes a post
- **THEN** the object contains exactly `id`, `title`, `displayTitle`, `slug`, `body`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`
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
`POST /studio/posts` with a JSON body holding `slug`, `body` and, optionally, `title` SHALL create a post with `status` `"draft"` and respond 201 with the created post and a `Location` header of `/studio/posts/{id}`. A `title` that is omitted or null SHALL create a post without a title.

#### Scenario: Valid post is created
- **WHEN** a client sends `POST /studio/posts` with a valid `title`, `slug` and `body`
- **THEN** the API responds 201
- **AND** the body is the new post with `status` `"draft"` and `createdAt` equal to `updatedAt`
- **AND** the `Location` header is `/studio/posts/{id}` using the new post's `id`

#### Scenario: Post without a title
- **WHEN** a client sends `POST /studio/posts` with a valid `slug` and `body` and no `title`, and again with `title` null
- **THEN** the API responds 201 both times with `title` null

#### Scenario: Required field missing
- **WHEN** a client sends `POST /studio/posts` without `slug` or `body`
- **THEN** the API responds 400 with a problem+json body naming each missing field
- **AND** no post is created

#### Scenario: Unknown or read-only field sent
- **WHEN** a client sends `POST /studio/posts` with a field other than `title`, `slug` and `body`, such as `status`, `id` or `displayTitle`
- **THEN** the API responds 400 with a problem+json body
- **AND** no post is created

#### Scenario: Body is not valid JSON
- **WHEN** a client sends `POST /studio/posts` with a malformed JSON body
- **THEN** the API responds 400 with a problem+json body

### Requirement: List posts
`GET /studio/posts` SHALL respond 200 with `items` and `nextCursor`. `items` SHALL hold posts of every status, drafts included, as summaries holding every post field except `body`, last updated first unless the client chooses another order. Paging SHALL follow "Studio list is paged".

#### Scenario: Posts exist
- **WHEN** posts A, B and C were created in that order, and A was then changed
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` holding A, C, B
- **AND** `nextCursor` is null

#### Scenario: List item fields
- **WHEN** a client sends `GET /studio/posts` and a post is listed
- **THEN** its item contains exactly `id`, `title`, `displayTitle`, `slug`, `status`, `publishedAt`, `tags`, `createdAt` and `updatedAt`, with the same values `GET /studio/posts/{id}` returns

#### Scenario: Untitled post in the list
- **WHEN** a post has no title and a body of 5 000 characters whose first sentence is "Went to the sea today."
- **THEN** its item has `title` null and `displayTitle` "Went to the sea today", as `GET /studio/posts/{id}` has

#### Scenario: Drafts and published posts
- **WHEN** one post is a draft and another is published
- **THEN** `GET /studio/posts` lists both

#### Scenario: No posts
- **WHEN** no posts exist
- **AND** a client sends `GET /studio/posts`
- **THEN** the API responds 200 with `items` as an empty array and `nextCursor` null

### Requirement: Change a post
`PATCH /studio/posts/{id}` with a JSON body holding one or more of `title`, `slug` and `body` SHALL change only the fields sent, set `updatedAt` to the time of the change, and respond 200 with the updated post. `title` null SHALL remove the post's title. `id`, `status` and `createdAt` SHALL NOT change. The `slug` of a published post SHALL NOT change: a different slug gets 409.

#### Scenario: Only the sent field changes
- **WHEN** a client sends `PATCH /studio/posts/{id}` with only `title` "New title"
- **THEN** the API responds 200
- **AND** the post's `title` is "New title" while `slug` and `body` keep their previous values
- **AND** `updatedAt` is later than or equal to the previous `updatedAt` and `createdAt` is unchanged

#### Scenario: Title removed
- **WHEN** a client sends `PATCH /studio/posts/{id}` with `title` null for a post titled "Hello"
- **THEN** the API responds 200 with `title` null and a `displayTitle` made from the post
- **AND** `GET /studio/posts/{id}` then returns `title` null

#### Scenario: Title added
- **WHEN** a client sends `PATCH /studio/posts/{id}` with `title` "Hello" for a post without a title
- **THEN** the API responds 200 with `title` and `displayTitle` both "Hello"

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

### Requirement: Stored post rules
The database SHALL enforce the post field rules (title, slug and body limits, and unique slugs) and SHALL reject any `status` other than `draft` or `published`. A post's title MAY be NULL; a post without a title SHALL store the text made from its body (empty when the body gives none), and a post with a title SHALL store none. A post with status `published` SHALL have a `published_at` time. A draft MAY keep a `published_at` from an earlier publication.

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
- **WHEN** a post with a NULL title and the text made from its body is written to the database directly
- **THEN** it is stored

#### Scenario: Made-up text out of step with the title
- **WHEN** a post with a NULL title and no text made from its body, or with a title and such text, is written to the database directly
- **THEN** the database rejects it

## ADDED Requirements

### Requirement: A post has a display title
Every post representation and list item SHALL carry `displayTitle`, a non-empty string. For a post with a title it SHALL equal `title`. For a post without one it SHALL be made from the start of the body (see "A display title made from the body"), or, when the body gives no text, from the post's date (see "A display title made from the date"). It SHALL follow the post's current title and body.

#### Scenario: Titled post
- **WHEN** a post has the title "Hello world"
- **THEN** its `displayTitle` is "Hello world"

#### Scenario: Body changed
- **WHEN** an untitled post's body changes from "First try." to "Second try."
- **THEN** its `displayTitle` changes from "First try" to "Second try"

#### Scenario: Every owner route
- **WHEN** an untitled post is created, read, listed, changed, published, unpublished or has its tags set
- **THEN** each response carries the same `displayTitle` rules

#### Scenario: Not a writable field
- **WHEN** a client sends `PATCH /studio/posts/{id}` with `displayTitle`
- **THEN** the API responds 400 with a problem+json body and the post is unchanged

### Requirement: A display title made from the body
For a post without a title, the API SHALL read the first 2 000 Unicode code points of the body as Markdown, take the plain text of its first paragraph or heading that has visible text (also inside quotes and lists), join its lines with single spaces, and keep its first sentence, shortened as in "A display title is short".

#### Scenario: First sentence
- **WHEN** the body is "Went to the sea today. The water was cold."
- **THEN** `displayTitle` is "Went to the sea today"

#### Scenario: Lines of a paragraph
- **WHEN** the body is "Went to\nthe sea" (one paragraph over two lines)
- **THEN** `displayTitle` is "Went to the sea"

#### Scenario: Other languages
- **WHEN** the body is "Сьогодні ходив до моря! Вода холодна."
- **THEN** `displayTitle` is "Сьогодні ходив до моря!"

#### Scenario: Text only after the first 2 000 code points
- **WHEN** the body starts with an unclosed code fence of 2 500 characters followed by a paragraph
- **THEN** `displayTitle` is made from the date

#### Scenario: Window counted in code points
- **WHEN** the body is a closed code block holding 1 500 characters outside the Basic Multilingual Plane (such as `𝔸`), then the paragraph "Hello."
- **THEN** `displayTitle` is "Hello", because the paragraph starts within the first 2 000 code points

### Requirement: A display title is short
A display title made from the body SHALL be at most 60 characters, counted as user-perceived characters (graphemes), `…` included. It SHALL drop one full stop at the end of its sentence; `?`, `!` and `…` stay. A longer sentence SHALL keep the whole words that fit in 59 characters and end with `…`; a longer first word SHALL keep its first 59. A result left empty SHALL give the date instead.

#### Scenario: Full stop dropped
- **WHEN** the body is "Went to the sea today."
- **THEN** `displayTitle` is "Went to the sea today"

#### Scenario: Question
- **WHEN** the body is "Is it spring yet? Not quite."
- **THEN** `displayTitle` is "Is it spring yet?"

#### Scenario: Long sentence
- **WHEN** the body's first sentence is "Today I finally sorted out the garden shed and found my grandfather's old toolbox under the boards"
- **THEN** `displayTitle` is "Today I finally sorted out the garden shed and found my…"

#### Scenario: One word longer than the limit
- **WHEN** the body starts with a 90-letter word
- **THEN** `displayTitle` is its first 59 characters followed by `…`, 60 in all

#### Scenario: Last word ends at the limit
- **WHEN** the body's first sentence is 70 characters and its 59th character ends a word followed by a space
- **THEN** `displayTitle` is its first 59 characters followed by `…`, 60 in all

#### Scenario: Emoji at the limit
- **WHEN** the body's first sentence is 70 characters and an emoji made of several code points straddles the cut
- **THEN** the emoji is kept whole or left out, never split

#### Scenario: Only a full stop
- **WHEN** an untitled draft created on 27 December 2026 has the body "."
- **THEN** `displayTitle` is "27 December 2026"

### Requirement: Markdown in a display title is plain text
A display title made from the body SHALL hold the text a reader sees, without Markdown syntax: emphasis, strikethrough and code marks removed, a link's text without its address, an image's alt text, character references decoded (`&amp;` as `&`), and backslash escapes removed. HTML tags SHALL be dropped, keeping the text between them as the site does; HTML blocks, code blocks and tables SHALL give no text.

#### Scenario: Formatting and links
- **WHEN** the body is "**Big** news: [the site](https://mandrii.com) is ~~down~~ `up` &amp; running."
- **THEN** `displayTitle` is "Big news: the site is down up & running"

#### Scenario: Heading first
- **WHEN** the body is "## Morning\n\nWent to the sea."
- **THEN** `displayTitle` is "Morning"

#### Scenario: Inline HTML
- **WHEN** the body is "hi <b>bold</b> end. More."
- **THEN** `displayTitle` is "hi bold end", as the site shows it

#### Scenario: HTML block first
- **WHEN** the body is "<div>\nSecret\n</div>\n\nAfter the block."
- **THEN** `displayTitle` is "After the block"

#### Scenario: Code block first
- **WHEN** the body is a fenced code block followed by the paragraph "After the code."
- **THEN** `displayTitle` is "After the code"

#### Scenario: Quote first
- **WHEN** the body is "> Be kind. Always."
- **THEN** `displayTitle` is "Be kind"

#### Scenario: Escaped characters
- **WHEN** the body is "2 \\* 3 is 6."
- **THEN** `displayTitle` is "2 * 3 is 6"

### Requirement: Footnotes in a display title
A footnote reference whose footnote is defined within the first 2 000 code points of the body SHALL give no text. A marker with no definition there SHALL stay as literal text, as the site shows it.

#### Scenario: Footnote reference
- **WHEN** the body is "Hello[^1]. More.\n\n[^1]: A note."
- **THEN** `displayTitle` is "Hello"

#### Scenario: Footnote marker without a definition
- **WHEN** the body is "Hello[^1]. More."
- **THEN** `displayTitle` is "Hello[^1]"

### Requirement: A display title made from the date
When a post without a title has a body that gives no text (empty, only whitespace, or only code, raw HTML, tables or images without alt text in its first 2 000 code points, or a sentence left empty by "A display title is short"), `displayTitle` SHALL be its date as day, month name and year (`27 December 2026`) on the calendar day in the `Europe/London` time zone: `publishedAt` when set, otherwise `createdAt`.

#### Scenario: Empty draft
- **WHEN** an untitled draft with an empty body was created at `2026-12-27T23:30:00.000Z`
- **THEN** `displayTitle` is "27 December 2026"

#### Scenario: Summer time
- **WHEN** an untitled post with an empty body was published at `2026-06-30T23:30:00.000Z`
- **THEN** `displayTitle` is "1 July 2026"

#### Scenario: Published later than created
- **WHEN** an untitled post with an empty body was created on 1 January 2027 and published on 5 January 2027
- **THEN** `displayTitle` is "1 January 2027" before publication and "5 January 2027" in the response of `PUT /studio/posts/{id}/publication` and afterwards

#### Scenario: Only a code block
- **WHEN** an untitled draft created on 27 December 2026 has a body holding only a fenced code block
- **THEN** `displayTitle` is "27 December 2026"
