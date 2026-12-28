# Spec Delta

## ADDED Requirements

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
