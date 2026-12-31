# Spec Delta

## ADDED Requirements

### Requirement: Workspace suites run at the same time
`npm test` at the repo root SHALL start the `test` script of every workspace that has one at the same time, and SHALL skip workspaces without one. It SHALL print each suite's output as one block when that suite ends, then a summary with each suite's result and time. It SHALL exit 0 only when every suite passed, and only after every suite has ended. When interrupted, it SHALL stop every process its suites started.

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

#### Scenario: Workspaces can't be listed
- **WHEN** `npm test` can't list the workspaces (the listing command fails or its output can't be read)
- **THEN** it prints the error, starts no suite, and exits non-zero

#### Scenario: No workspace has tests
- **WHEN** the workspaces are listed but none has a `test` script
- **THEN** `npm test` prints that no tests were found, starts nothing, and exits non-zero instead of passing with no tests run

#### Scenario: Run interrupted
- **WHEN** `npm test` is stopped with Ctrl+C or SIGTERM while suites and their test servers are running
- **THEN** every suite and every process it started stops, no test server is left listening on its port, and `npm test` exits non-zero

#### Scenario: A suite can't start
- **WHEN** a workspace's `test` script fails to start (for example, its command doesn't exist)
- **THEN** that suite counts as failed, its error is printed in its block, and `npm test` exits non-zero
