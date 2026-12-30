# Spec Delta

## ADDED Requirements

### Requirement: Workspace suites run at the same time
`npm test` at the repo root SHALL start the `test` script of every workspace that has one at the same time, and SHALL skip workspaces without one. It SHALL print each suite's output as one block when that suite ends, then a summary with each suite's result and time. It SHALL exit 0 only when every suite passed, and only after every suite has ended.

#### Scenario: All suites pass
- **WHEN** every workspace's `test` script exits 0
- **THEN** `npm test` prints each suite's output and a summary listing every suite as passed, and exits 0

#### Scenario: One suite fails
- **WHEN** one workspace's `test` script exits non-zero while the others pass
- **THEN** the other suites still run to their end, the summary names the failed suite, its full output is printed, and `npm test` exits non-zero

#### Scenario: Outputs don't interleave
- **WHEN** two suites print at the same time
- **THEN** each suite's lines appear together in its own block, headed with its workspace name

#### Scenario: Workspace without tests
- **WHEN** a workspace has no `test` script
- **THEN** `npm test` doesn't run anything for it and still passes if the others pass

#### Scenario: A suite can't start
- **WHEN** a workspace's `test` script fails to start (for example, its command doesn't exist)
- **THEN** that suite counts as failed, its error is printed in its block, and `npm test` exits non-zero
