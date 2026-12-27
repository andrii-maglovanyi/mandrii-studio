# post-tags Specification

## Purpose

Lets the owner set the tags of a post by name through the API, creating tags the first time they are used and never leaving a half-applied change.

## Requirements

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

### Requirement: Tag names
A tag name SHALL be trimmed, have each run of whitespace inside it collapsed to one space, and then be 1 to 50 Unicode code points. A name whose slug (see "Tag slugs and matching") would be empty SHALL be rejected, so a name needs at least one ASCII letter or digit. A name containing U+0000 SHALL be rejected.

#### Scenario: Name with no ASCII letter or digit
- **WHEN** a client sets the tags to `["???"]` or `["Київ"]`
- **THEN** the API responds 400 with a problem+json body whose `errors` name `tags.0`
- **AND** no tag is created and the post is unchanged

#### Scenario: Blank or too long name
- **WHEN** a client sets the tags to `["   "]` or a name of 51 code points after trimming
- **THEN** the API responds 400 with a problem+json body whose `errors` name `tags.0`
- **AND** no tag is created and the post is unchanged

### Requirement: Tag slugs and matching
A tag's slug SHALL be its name without accents (Unicode NFKD, combining marks removed), in lowercase, with every run of characters other than `a-z` and `0-9` replaced by one hyphen, cut to 100 characters, then stripped of leading and trailing hyphens. A name SHALL stand for the existing tag with the same slug, and otherwise a new tag with that name and slug SHALL be created. Names with the same slug SHALL count once.

#### Scenario: Name matches an existing tag
- **WHEN** the tag "Machine Learning" exists and a client sets the tags to `["machine   learning"]`
- **THEN** the post carries the existing tag, still named "Machine Learning"
- **AND** no second tag is created

#### Scenario: New tag is created
- **WHEN** no tag has the slug "rust" and a client sets the tags to `["Rust"]`
- **THEN** a tag with slug "rust" and name "Rust" is created and the post carries it

#### Scenario: Accents and punctuation
- **WHEN** a client sets the tags to `["Café au lait"]`
- **THEN** the tag's slug is "cafe-au-lait" and its name is "Café au lait"

#### Scenario: Very long name
- **WHEN** a client sets a name of 50 characters whose slug would end in a hyphen if cut at 100 characters
- **THEN** the stored slug has no leading or trailing hyphen

#### Scenario: Name clashes with another tag's name
- **WHEN** a tag with slug "foo-old" and name "Foo" exists and a client sets the tags to `["foo"]`
- **THEN** the API responds 409 with a problem+json body
- **AND** no tag is created and the post is unchanged

### Requirement: At most five tags
A post SHALL carry at most 5 tags. Names that give the same slug SHALL count once.

#### Scenario: Five tags
- **WHEN** a client sets five different tags
- **THEN** the API responds 200

#### Scenario: Six tags
- **WHEN** a client sets six names with six different slugs
- **THEN** the API responds 400 with a problem+json body whose `errors` name `tags`
- **AND** no tag is created and the post is unchanged

#### Scenario: Duplicates count once
- **WHEN** a client sets `["Go", "go", "GO", "Rust", "Python", "SQL", "Linux"]`
- **THEN** the API responds 200 and the post carries five tags

### Requirement: Tag changes are all or nothing
Creating tags, replacing the post's links and changing `updatedAt` SHALL happen in one transaction. If any step fails, no tag SHALL be created and the post SHALL keep its previous tags. Requests that create the same tags, in any order, or change the same post SHALL all succeed and SHALL leave a consistent result.

#### Scenario: A step fails halfway
- **WHEN** a client sets the tags to `["new-one", "new-two"]` and linking the second tag fails in the database
- **THEN** the API responds 500 with a problem+json body
- **AND** neither "new-one" nor "new-two" exists, and the post carries its previous tags

#### Scenario: Same new tag at once
- **WHEN** a transaction that has created the tag "rust" has not committed yet and a client sets the tags of a post to `["Rust"]`
- **THEN** the request waits, and once the transaction commits it responds 200
- **AND** exactly one tag has the slug "rust"

#### Scenario: Overlapping tags in opposite order
- **WHEN** two clients set the tags of two posts to `["a", "b"]` and `["b", "a"]` at the same time and neither tag exists
- **THEN** both get 200 and exactly one tag has each slug

#### Scenario: Two changes to one post at once
- **WHEN** a transaction holds the post's row and a client sets the post's tags
- **THEN** the request waits until the transaction ends
- **AND** two concurrent changes to one post leave exactly one of the two lists, not a mix
