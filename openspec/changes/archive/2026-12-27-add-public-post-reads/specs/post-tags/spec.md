# Spec Delta

## MODIFIED Requirements

### Requirement: Set a post's tags
`PUT /studio/posts/{id}/tags` with a JSON body `{ "tags": [names] }` SHALL make the post carry exactly the tags the names stand for and respond 200 with the post. An empty list SHALL remove every tag from the post. It SHALL work on drafts and published posts alike. `updatedAt` SHALL change only when the set of tags changes. The body SHALL hold at most 20 names, each at most 200 characters.

#### Scenario: Tags are set
- **WHEN** a client sends `PUT /studio/posts/{id}/tags` with `{ "tags": ["Machine Learning", "Go"] }`
- **THEN** the API responds 200 and the post's `tags` are `[{ "slug": "go", "name": "Go" }, { "slug": "machine-learning", "name": "Machine Learning" }]` (sorted by lowercase name, comparing characters by code point (names are unique ignoring case, so there are no ties))
- **AND** `updatedAt` is the time of the request

#### Scenario: List replaces the old tags
- **WHEN** a post carries the tags "a" and "b" and a client sends `{ "tags": ["b", "c"] }`
- **THEN** the post carries exactly "b" and "c"
- **AND** the tag "a" still exists

#### Scenario: Empty list clears the tags
- **WHEN** a post carries a tag and a client sends `{ "tags": [] }`
- **THEN** the API responds 200 with `tags` as an empty array

#### Scenario: Same tags again
- **WHEN** a post already carries exactly the tags a client sends
- **THEN** the API responds 200 and `updatedAt` is unchanged

#### Scenario: Post does not exist
- **WHEN** a client sends `PUT /studio/posts/{id}/tags` with an id no post has, including one that is not a valid id, such as "abc" or one containing `%00`
- **THEN** the API responds 404 with a problem+json body
- **AND** no tag is created

#### Scenario: Invalid body
- **WHEN** a client sends `PUT /studio/posts/{id}/tags` without `tags`, with `tags` that is not an array, with more than 20 names, or with a field other than `tags`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `tags` (or the other field)
- **AND** the post and the tags are unchanged

#### Scenario: Item that is not a usable string
- **WHEN** a client sends `{ "tags": ["Go", 5] }` or a name longer than 200 characters or one containing U+0000
- **THEN** the API responds 400 with a problem+json body whose `errors` name the item, such as `tags.1`
- **AND** the post and the tags are unchanged
