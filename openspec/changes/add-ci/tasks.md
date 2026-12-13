# Tasks

CI config has no unit tests, so "red first" here means: each failure scenario in the specs is triggered on a throwaway draft PR (branch `ci-proof/<topic>`, never merged, closed and deleted afterwards) and the run log shows it failing for the expected reason before the task counts as done. Quote the failing log line in the commit message or PR comment.

## 1. Setup

- [x] 1.1 After PR #3 is merged, rebase `change/add-ci` onto `main`. Verify `npm ci`, `npm run lint`, `npm run typecheck` and `npm test` exit 0 from the repo root on Node 26.
- [x] 1.2 Decide how CI validates specs. Installing `@fission-ai/openspec@2.3.0` brought in a `tar` with high-severity advisories and no upstream fix; the user chose to leave spec validation out of CI (design §5). Verify the install is reverted: `package.json` and `package-lock.json` match `main` and `npm audit` reports 0 vulnerabilities.

## 2. CI workflow

- [x] 2.1 Look up the current release commit SHAs of `actions/checkout`, `actions/setup-node` and `actions/dependency-review-action` with `gh api`, and write `.github/workflows/ci.yml` as in design §1. Push and open this change's PR as a draft. Verify on that PR: jobs `checks` and `dependency-review` both pass, the setup-node log shows Node 26, and the job's "GITHUB_TOKEN Permissions" log lists only `Contents: read`.
- [x] 2.2 Start with failing proofs for the `checks` job on `ci-proof/checks`, one commit each, reverting before the next: a lint error, a type error, and a failing test. Verify each run fails at the expected step, and that the final commit (all reverted) passes.
- [x] 2.3 Start with failing proofs for install and environment on `ci-proof/env`: `package.json` changed without the lockfile (`npm ci` fails), `.nvmrc` removed (setup-node fails), a step calling `gh api -X POST .../git/refs` with `GITHUB_TOKEN` (403), and a vulnerable package such as `lodash@4.17.20` added (`dependency-review` fails and names the advisory). Then push two commits within a few seconds and verify the first run shows "cancelled". Verify `timeout-minutes: 10` is set on both jobs by reading the file (not proven live: it would take 10 minutes per run).

## 3. Dependency updates

- [ ] 3.1 Write `.github/dependabot.yml` as in design §5 (npm and github-actions, weekly, grouped, ignores for `typescript` major and `@types/node` major). Verify the file against GitHub's documented `dependabot.yml` keys and that the CI run on this PR still passes. Dependabot reads it only from `main`, so the live check is in Workflow follow-up.

## 4. Repo settings

- [ ] 4.1 Restrict Actions: `allowed_actions: selected`, `sha_pinning_required: true`, `github_owned_allowed: true`, `verified_allowed: false`, no patterns (design §4). Start with failing proofs on `ci-proof/actions`: a workflow using `actions/checkout@v6` (tag) and one using any non-GitHub action pinned by SHA; verify GitHub refuses both. Verify by reading both settings back with `gh api`, and that this change's PR still runs green.
- [ ] 4.2 Turn on CodeQL default setup (design §3). Verify `gh api .../code-scanning/default-setup` shows `state: configured` with `javascript-typescript`, and that a CodeQL analysis completes on this change's PR. If the Actions restriction blocks it, stop and report.
- [ ] 4.3 Save the current `main` ruleset JSON, then PUT it back with the `required_status_checks` (`checks`, `dependency-review`, integration id 15368, not strict) and `code_scanning` (CodeQL, `high_or_higher`, `errors`) rules added (design §2). Verify by reading it back and diffing against the saved copy: only the two new rules differ. Then start with failing proofs: on `ci-proof/gate`, a failing test leaves `gh pr view --json mergeStateStatus` at `BLOCKED`; a route that passes a query parameter to `eval` gets a CodeQL alert of high or critical severity and is `BLOCKED` too. Verify this change's PR shows as mergeable once green.

## 5. Docs and backlog

- [ ] 5.1 Add a "Checks and CI" section to `README.md`: what runs on PRs and `main`, how to run the same checks locally, the GitHub settings that live outside the repo (ruleset rules, Actions restriction, CodeQL default setup, Dependabot), and that CI doesn't validate specs, so run `openspec validate --all --strict` locally when specs change. Verify each command in the section runs as written.
- [ ] 5.2 Update `docs/backlog.md`: remove the CI item (keep `impeccable detect` as a note on the Impeccable item) and the "After CI exists" item; add CD (Docker image, host, deploy, after a host is picked and the API has authentication), test coverage reports, OpenSpec validation in CI once `skills` depends on a fixed `tar` (8.0.2+), the `ci-ok` gate job for when the repo has several skippable jobs, and actionlint. Verify by reading the file.

## 6. Integration check

- [ ] 6.1 Close and delete every `ci-proof/*` branch and PR. Read every changed setting live with `gh api` and check each spec scenario has evidence (a run link, a log line, or a read-back), listing any scenario only checked by reading config. Verify `npm test`, `npm run lint`, `npm run typecheck` and `openspec validate --all --strict --no-interactive` exit 0 locally and this change's PR is green.

## Workflow follow-up

- Run `requesting-code-review` on the branch commits.
- Archive the change with `openspec-archive-change` so the specs merge with the code.
- Finish with `finishing-a-development-branch`.
- After merge: confirm the push to `main` got a full CI run and a CodeQL analysis, Dependabot lists both ecosystems under Insights → Dependency graph → Dependabot without config errors, and the first update PRs run the required checks.
