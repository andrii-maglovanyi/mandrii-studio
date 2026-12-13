# Proposal

## Why

Nothing checks a change before it reaches `main`: `npm test`, `npm run lint` and `npm run typecheck` run only when someone remembers to run them locally, and the `main` ruleset can't require a check that doesn't exist. The API is the first service and more are coming (web, Go services, a Python service), so the checks and the merge gate should exist before the second service does. Deployment needs a host, which isn't picked yet, so this change covers CI only.

## What Changes

- A GitHub Actions workflow that runs on every pull request to `main` and every push to `main`: install the locked dependencies with the Node version from `.nvmrc`, then lint, typecheck, test (all workspaces) and validate the OpenSpec specs.
- A dependency review check on pull requests that fails when a PR adds a dependency with a known vulnerability of moderate severity or higher.
- CodeQL code scanning for TypeScript on pull requests, on `main`, and weekly.
- Dependabot: weekly grouped update PRs for npm packages and workflow actions, plus the security updates that are already on.
- Repo settings, applied with `gh` and verified:
  - The `main` ruleset requires the CI and dependency review checks to pass, and blocks merging on high or critical code scanning alerts.
  - Actions may only use GitHub-created actions, pinned to a full commit SHA.
- README section describing the checks, how to run them locally, and which GitHub settings are configured outside the repo.
- Backlog updated: the CI items are removed, and CD, coverage and the later CI items are added.

## Capabilities

### New Capabilities
- `ci`: which checks run on pull requests and `main`, what makes them fail, and how they gate merging into `main`.
- `supply-chain-security`: limits on which third-party code runs in CI and enters the dependency tree, plus automated update proposals and code scanning.

### Modified Capabilities
None.

## Out of scope

- CD of any kind: build artifacts, Docker images, deploy, environments, release tags. It comes after a host is picked, and the API needs authentication before it can be public (see `api/README.md`).
- Test coverage reports or thresholds (backlog).
- Checks for services that don't exist yet (web, Go, Python). The workflow runs the root scripts, so new TypeScript workspaces are covered automatically. Other languages add their own jobs in their own changes.
- Pre-commit hooks, gitleaks, Playwright, `impeccable detect`, and OpenAPI linting (each stays in the backlog).
- Running checks only on changed paths (see design).

## Impact

- New files: `.github/workflows/ci.yml`, `.github/dependabot.yml`.
- GitHub settings changed: the `main` ruleset (adds required status checks and a code scanning rule), Actions permissions (allowed actions and SHA pinning), and CodeQL default setup turned on. None of these live in the repo, so the README lists them.
- One new devDependency: `@fission-ai/openspec`, pinned to 2.3.0 (the version the README names), so CI can validate specs with a locked, reviewed install. Per AGENTS.md it needs your approval at apply; design §5 gives the reason and the alternative.
- Depends on [PR #3](https://github.com/andrii-maglovanyi/mandrii-studio/pull/3) (the API and root scripts). Apply starts after it is merged and this branch is updated from `main`.
- No application code or existing specs change.
