# supply-chain-security Specification

## Purpose

Limits what third-party code can run in CI or enter the dependency tree, finds known vulnerabilities and code flaws before they merge, and proposes dependency updates automatically.

## Requirements

### Requirement: Only pinned GitHub-created actions run
GitHub Actions in this repository SHALL only run actions created by GitHub or stored in the repository owner's own repositories, and each SHALL be referenced by a full commit SHA, not a tag or branch.

#### Scenario: Allowed action
- **WHEN** a workflow uses a GitHub-created action pinned to a full commit SHA
- **THEN** the workflow runs

#### Scenario: Third-party action
- **WHEN** a workflow uses an action not created by GitHub
- **THEN** GitHub refuses to run the workflow

#### Scenario: Tag reference
- **WHEN** a workflow references an action by a tag such as `v4`
- **THEN** GitHub refuses to run the workflow

### Requirement: Vulnerable new dependencies are blocked
On every pull request to `main`, the dependency review check SHALL compare the dependency changes against GitHub's advisory database and SHALL fail when the pull request adds or upgrades to a package version with a known vulnerability of moderate severity or higher.

#### Scenario: No vulnerable changes
- **WHEN** a pull request changes no dependencies, or only adds versions without known advisories
- **THEN** the dependency review check passes

#### Scenario: Vulnerable package added
- **WHEN** a pull request adds a package version with a moderate, high or critical advisory
- **THEN** the dependency review check fails and names the package and advisory

### Requirement: Code is scanned for security flaws
CodeQL SHALL scan the repository's TypeScript and JavaScript on every pull request to `main`, on every push to `main`, and weekly. A pull request SHALL NOT be mergeable while it introduces a code scanning alert of high or critical security severity, or an alert of error severity.

#### Scenario: Clean pull request
- **WHEN** a pull request introduces no new code scanning alerts
- **THEN** code scanning does not block the merge

#### Scenario: Pull request introduces a high-severity alert
- **WHEN** a pull request introduces a CodeQL alert of high or critical security severity
- **THEN** GitHub blocks the merge until the alert is fixed or dismissed

#### Scenario: Scheduled scan finds a new issue
- **WHEN** the weekly scan finds an alert in code already on `main` (for example from new CodeQL queries)
- **THEN** the alert appears in the repository's Security tab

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
