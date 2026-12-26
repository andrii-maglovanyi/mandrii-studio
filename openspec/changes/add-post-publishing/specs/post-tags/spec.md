# Spec Delta

## Purpose

Lets the owner set the tags of a post by name through the API, creating tags the first time they are used and never leaving a half-applied change.

## ADDED Requirements

### Requirement: Set a post's tags
`PUT /posts/{id}/tags` with a JSON body `{ "tags": [names] }` SHALL make the post carry exactly the tags the names stand for and respond 200 with the post. An empty list SHALL remove every tag from the post. It SHALL work on drafts and published posts alike. `updatedAt` SHALL change only when the set of tags changes.

#### Scenario: Tags are set
- **WHEN** a client sends `PUT /posts/{id}/tags` with `{ "tags": ["Machine Learning", "Go"] }`
- **THEN** the API responds 200 and the post's `tags` are `[{ "slug": "go", "name": "Go" }, { "slug": "machine-learning", "name": "Machine Learning" }]`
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
- **WHEN** a client sends `PUT /posts/{id}/tags` with an id no post has, in any format
- **THEN** the API responds 404 with a problem+json body
- **AND** no tag is created

#### Scenario: Invalid body
- **WHEN** a client sends `PUT /posts/{id}/tags` without `tags`, with `tags` that is not an array of strings, or with a field other than `tags`
- **THEN** the API responds 400 with a problem+json body naming the field
- **AND** the post and the tags are unchanged

### Requirement: Tag names and matching
A tag name SHALL be trimmed, have each run of whitespace inside it collapsed to one space, and then be 1 to 50 characters without the NUL character. A name's slug SHALL be its lowercase form with accents removed and every run of other characters replaced by one hyphen, without a leading or trailing hyphen. A name SHALL stand for the existing tag with the same slug, and otherwise a new tag with that name and slug SHALL be created. Names with the same slug SHALL count once.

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

#### Scenario: Name with no letter or digit
- **WHEN** a client sets the tags to `["???"]`, `["   "]` or a name of 51 characters or one containing U+0000
- **THEN** the API responds 400 with a problem+json body naming `tags`
- **AND** no tag is created and the post is unchanged

### Requirement: At most five tags
A post SHALL carry at most 5 tags. Names that give the same slug SHALL count once.

#### Scenario: Five tags
- **WHEN** a client sets five different tags
- **THEN** the API responds 200

#### Scenario: Six tags
- **WHEN** a client sets six names with six different slugs
- **THEN** the API responds 400 with a problem+json body naming `tags`
- **AND** no tag is created and the post is unchanged

#### Scenario: Duplicates count once
- **WHEN** a client sets `["Go", "go", "GO", "Rust", "Python", "SQL", "Linux"]`
- **THEN** the API responds 200 and the post carries five tags

### Requirement: Tag changes are all or nothing
Creating tags, replacing the post's links and changing `updatedAt` SHALL happen in one transaction. If any step fails, no tag SHALL be created and the post SHALL keep its previous tags. Two requests creating the same tag at once SHALL both succeed.

#### Scenario: A step fails halfway
- **WHEN** a client sets the tags to `["new-one", "new-two"]` and linking the second tag fails in the database
- **THEN** the API responds 500 with a problem+json body
- **AND** neither "new-one" nor "new-two" exists, and the post carries its previous tags

#### Scenario: Same new tag at once
- **WHEN** two clients set the tags of two different posts to `["Rust"]` at the same time and no tag has the slug "rust"
- **THEN** both get 200 and exactly one tag has the slug "rust"

#### Scenario: Two changes to one post at once
- **WHEN** two clients set different tag lists on the same post at the same time
- **THEN** both get 200 and the post carries exactly one of the two lists, not a mix
