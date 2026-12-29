# Spec Delta

## ADDED Requirements

### Requirement: Studio list search
`GET /studio/posts` SHALL accept `q` to list only posts that match it. `q` is split at whitespace into words, and a post SHALL match when every word appears in its title or its body, anywhere, including inside a longer word. Words may be found in different fields. Results SHALL keep the chosen sort and paging. `q` SHALL combine with `status` and `tag`: a post must match all of them.

#### Scenario: Word in the title or the body
- **WHEN** post A has the title "Trip to the sea", post B has "sea" only in its body, and post C has neither
- **AND** a client sends `GET /studio/posts?q=sea`
- **THEN** `items` holds A and B, last updated first, and not C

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

## MODIFIED Requirements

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
- **AND** sends it to `GET /studio/posts?sort=updatedAt&order=desc`
- **THEN** the API responds 200 with the next page

#### Scenario: Cursor from a public list
- **WHEN** a client sends a `nextCursor` from `GET /posts` to `GET /studio/posts`, or one from `GET /studio/posts` to `GET /posts`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `cursor`
