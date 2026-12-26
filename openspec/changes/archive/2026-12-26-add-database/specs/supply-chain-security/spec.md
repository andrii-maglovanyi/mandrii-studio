# Spec Delta

## MODIFIED Requirements

### Requirement: Dependency updates are proposed automatically
Every week, the repository SHALL receive pull requests updating npm packages, workflow actions and the container images in `compose.yaml`, grouped so that minor and patch updates for each ecosystem arrive as one pull request. Security updates SHALL be proposed as soon as an advisory affects an installed package. Update pull requests SHALL go through the same required checks as any other pull request.

#### Scenario: Weekly updates available
- **WHEN** new minor or patch versions of several npm packages are released during the week
- **THEN** one pull request updates them together

#### Scenario: Action update
- **WHEN** a GitHub-created action used in a workflow releases a new version
- **THEN** a pull request updates its pinned commit SHA

#### Scenario: Image update
- **WHEN** a new PostgreSQL 18 minor version of the image in `compose.yaml` is released
- **THEN** a pull request updates its tag

#### Scenario: Update breaks the build
- **WHEN** an update pull request makes lint, typecheck or tests fail
- **THEN** its CI check fails and it cannot be merged

### Requirement: Deliberate version pins are respected
Automatic update pull requests SHALL NOT propose a new major version of `typescript`, `@types/node` or the PostgreSQL image. TypeScript stays on 6.x until typescript-eslint supports 7, `@types/node` follows the Node major version in `.nvmrc`, and a PostgreSQL major upgrade needs a data migration, so it's done by hand.

#### Scenario: TypeScript 7 available
- **WHEN** TypeScript 7 is released
- **THEN** no automatic pull request proposes it

#### Scenario: Security fix in a pinned package
- **WHEN** an advisory affects the installed TypeScript 6.x version and a fixed 6.x version exists
- **THEN** an update pull request proposes the fixed 6.x version

#### Scenario: New PostgreSQL major
- **WHEN** a PostgreSQL 19 image is available
- **THEN** no automatic pull request proposes it
