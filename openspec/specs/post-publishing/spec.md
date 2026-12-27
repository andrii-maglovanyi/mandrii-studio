# post-publishing Specification

## Purpose

Lets the owner publish a post and take it back to a draft through the API, keeping the date of the first publication.

## Requirements

### Requirement: Publish a post
`PUT /studio/posts/{id}/publication` SHALL set the post's `status` to `"published"` and respond 200 with the post. The first publication SHALL set `publishedAt` and `updatedAt` to the time of the request. Publishing a post that is already published SHALL change nothing.

#### Scenario: Draft is published
- **WHEN** a draft with `publishedAt` null exists and a client sends `PUT /studio/posts/{id}/publication`
- **THEN** the API responds 200 with `status` `"published"`
- **AND** `publishedAt` and `updatedAt` are the time of the request
- **AND** `createdAt` is unchanged

#### Scenario: Already published
- **WHEN** a published post exists and a client sends `PUT /studio/posts/{id}/publication`
- **THEN** the API responds 200 with the post unchanged, including `publishedAt` and `updatedAt`

#### Scenario: Republished after unpublishing
- **WHEN** a post was published, then unpublished, and a client sends `PUT /studio/posts/{id}/publication`
- **THEN** the API responds 200 with `status` `"published"`
- **AND** `publishedAt` is still the time of the first publication

#### Scenario: Post does not exist
- **WHEN** a client sends `PUT /studio/posts/{id}/publication` with an id no post has, including one that is not a valid id, such as "abc" or one containing `%00`
- **THEN** the API responds 404 with a problem+json body

### Requirement: Unpublish a post
`DELETE /studio/posts/{id}/publication` SHALL set the post's `status` back to `"draft"` and respond 204 with no body. It SHALL keep `publishedAt`. When the status changes, it SHALL set `updatedAt` to the time of the request.

#### Scenario: Published post is unpublished
- **WHEN** a published post exists and a client sends `DELETE /studio/posts/{id}/publication`
- **THEN** the API responds 204 with no body
- **AND** `GET /studio/posts/{id}` shows `status` `"draft"` with the same `publishedAt` as before

#### Scenario: Unpublish repeated
- **WHEN** a client sends `DELETE /studio/posts/{id}/publication` for a post that is already a draft
- **THEN** the API responds 204 and the post is unchanged

#### Scenario: Post does not exist
- **WHEN** a client sends `DELETE /studio/posts/{id}/publication` with an id no post has, including one that is not a valid id, such as "abc" or one containing `%00`
- **THEN** the API responds 404 with a problem+json body

#### Scenario: Publish and unpublish at the same time
- **WHEN** a client publishes a post while another unpublishes it
- **THEN** both succeed, one after the other
- **AND** the post ends in the state of the request that ran last

#### Scenario: Unpublished post leaves the public routes
- **WHEN** a post is the only published post with the tag "ml" and is then unpublished
- **THEN** `GET /tags` no longer lists "ml"
- **AND** `GET /tags/ml/posts` responds 404
