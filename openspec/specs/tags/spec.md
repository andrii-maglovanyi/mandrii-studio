# tags Specification

## Purpose

Stores the tags readers use to browse posts by topic, and which posts carry which tags. The API for tags comes in a later change; this capability starts with the rules the database enforces.

## Requirements

### Requirement: Stored tag rules
The database SHALL store each tag with an `id`, a `slug`, a `name` and a `created_at` time. The slug SHALL follow the post slug rules (1 to 100 characters of `a-z`, digits and single hyphens, not starting or ending with a hyphen) and SHALL be unique. The name SHALL be 1 to 50 characters, not only whitespace, and unique regardless of case.

#### Scenario: Valid tag
- **WHEN** a tag with slug "machine-learning" and name "Machine Learning" is inserted
- **THEN** it is stored with `created_at` set to the time of the insert

#### Scenario: Invalid slug
- **WHEN** a tag with slug "Machine Learning" or "-ml" is inserted
- **THEN** the database rejects it

#### Scenario: Duplicate slug
- **WHEN** a tag with slug "machine-learning" exists and another tag with that slug is inserted
- **THEN** the database rejects the second tag

#### Scenario: Name differs only in case
- **WHEN** a tag named "Machine Learning" exists and a tag named "machine learning" is inserted
- **THEN** the database rejects the second tag

#### Scenario: Blank or long name
- **WHEN** a tag with name "   " or a name of 51 characters is inserted
- **THEN** the database rejects it

### Requirement: Posts link to tags
The database SHALL store which tags a post carries, at most one link per post and tag. A link SHALL refer to an existing post and an existing tag. Deleting a post or a tag SHALL delete its links and nothing else.

#### Scenario: Post carries two tags
- **WHEN** a post is linked to tags "a" and "b"
- **THEN** both links are stored

#### Scenario: Same link twice
- **WHEN** a post is already linked to a tag and the same link is inserted again
- **THEN** the database rejects the second link

#### Scenario: Link to a missing post or tag
- **WHEN** a link names a post or a tag that doesn't exist
- **THEN** the database rejects it

#### Scenario: Post deleted
- **WHEN** a post linked to a tag is deleted
- **THEN** its links are gone and the tag still exists

#### Scenario: Tag deleted
- **WHEN** a tag linked to a post is deleted
- **THEN** its links are gone and the post still exists
