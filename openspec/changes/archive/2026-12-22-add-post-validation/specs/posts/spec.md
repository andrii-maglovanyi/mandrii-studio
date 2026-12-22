# Spec Delta

## MODIFIED Requirements

### Requirement: Post representation
The API SHALL represent a post as a JSON object with `id` (server-assigned, opaque string), `title`, `slug`, `body`, `status`, `createdAt` and `updatedAt` (ISO 8601 UTC timestamps). Every post SHALL have `status` `"draft"`.

#### Scenario: Post fields
- **WHEN** a client reads any post
- **THEN** the object contains exactly `id`, `title`, `slug`, `body`, `status`, `createdAt` and `updatedAt`
- **AND** `status` is `"draft"`

#### Scenario: Internal fields never leave the server
- **WHEN** storage holds a field outside the representation for a post, such as an internal note
- **AND** a client creates, lists, reads or changes that post
- **THEN** no response contains that field
