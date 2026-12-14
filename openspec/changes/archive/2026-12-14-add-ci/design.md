# Design

## Context

After [PR #3](https://github.com/andrii-maglovanyi/mandrii-studio/pull/3) merges, `main` has one npm workspace (`api/`) and root scripts that fan out to workspaces: `npm test`, `npm run typecheck` (both `--workspaces --if-present`) and `npm run lint` (ESLint over the whole repo). Node is 26 (`.nvmrc`, `engines.node >=26`). The API has no build step: it runs TypeScript through `tsx`.

GitHub state read on 2026-12-13 with `gh api`:
- Public repo, squash merge only.
- Ruleset `main` (id 29297637, active, no bypass actors): blocks deletion and force push, requires linear history, and requires a pull request with 0 approvals and resolved threads. No status checks.
- Actions: all actions allowed, SHA pinning not required.
- Secret scanning, push protection, Dependabot alerts and Dependabot security updates are on. CodeQL default setup is `not-configured`.

Requirements are in `specs/ci` and `specs/supply-chain-security`.

## Goals / Non-Goals

**Goals:**
- One CI run per commit that matches the local root checks exactly, so "green locally" and "green in CI" mean the same thing.
- A merge gate the owner can't skip by accident.
- A layout that takes new services without rewriting the workflow.

**Non-Goals:**
- Build artifacts, caching beyond npm's download cache, or a test matrix across Node versions (production will run one Node version, the one in `.nvmrc`).
- Workflow linting (actionlint). It would be a third-party action or binary; the first CI run already shows syntax errors.

## Decisions

### 1. One workflow, two jobs

```
.github/workflows/ci.yml
  on: pull_request (branches: main), push (branches: main)
  permissions: contents: read            # workflow-wide, least privilege
  concurrency: PRs grouped by ref (cancel in progress); pushes grouped by commit SHA
  jobs:
    checks             (timeout 10 min)
      checkout (persist-credentials: false)
      setup-node (node-version-file: .nvmrc, cache: npm)
      npm ci
      npm run lint
      npm run typecheck
      npm test
    dependency-review  (pull_request only, timeout 10 min)
      actions/dependency-review-action (fail-on-severity: moderate,
        fail-on-scopes: runtime, development; the default is runtime only)
```

The job names `checks` and `dependency-review` are what the ruleset requires, so renaming a job later means updating the ruleset in the same PR.

Steps run in order and stop at the first failure, which is GitHub's default. Lint goes first because it's fastest to fail.

*Why `npm ci`:* it installs exactly what the lockfile says and fails if `package.json` and the lockfile disagree (spec: "Lockfile out of sync"). `npm install` would quietly resolve new versions.

*Why `persist-credentials: false`:* by default checkout leaves the job token in `.git/config`, where any script run later (an npm postinstall, for example) can read it. The token is read-only here anyway; this removes it from disk too.

*Why no path filters:* a run takes about a minute, and a required check that is skipped by a path filter stays "pending" and blocks the merge. When the repo has slow jobs for other languages, each can get a path filter plus an always-running gate job (see §6).

*Alternative:* separate workflows per check. Rejected: more required check names to keep in sync with the ruleset, and each repeats checkout and install.

### 2. Merge gate in the existing ruleset

Add two rules to ruleset `main` with `gh api -X PUT repos/.../rulesets/29297637`, sending the full current rule list plus the new rules (the PUT replaces `rules`, so leaving one out deletes it):

- `required_status_checks`: `checks` and `dependency-review`, from the GitHub Actions app (integration id 15368, so another app can't post a fake passing check with the same name). `strict_required_status_checks_policy: false`: the branch doesn't have to be up to date with `main` before merging. With one developer and squash merges, "update branch" on every PR is friction for little gain. Pushes to `main` still run CI, so a bad combination shows up right after merge.
- `code_scanning`: tool `CodeQL`, `security_alerts_threshold: high_or_higher`, `alerts_threshold: errors`.

The ruleset already has no bypass actors, so the owner is gated too. The rule has to be added after the workflow has run once, otherwise GitHub offers no check to pick and a typo would block every PR.

### 3. CodeQL default setup, not a workflow file

Turned on with `gh api -X PATCH repos/.../code-scanning/default-setup -f state=configured`. GitHub picks the languages (it already detects `javascript-typescript`), runs on PRs, pushes to `main` and weekly, and updates the queries itself.

*Alternative:* advanced setup (a `codeql.yml` workflow). It allows custom queries and build steps. Rejected for now: TypeScript needs no build for CodeQL, and the file would be one more thing to maintain. Switching later is a settings change plus one file.

*Trade-off:* the CodeQL config isn't in the repo, so the README lists it with the other settings.

### 4. Actions restricted to GitHub-created, SHA-pinned

`PUT repos/.../actions/permissions` with `allowed_actions: selected` and `sha_pinning_required: true`, then `PUT .../actions/permissions/selected-actions` with `github_owned_allowed: true`, `verified_allowed: false` and no patterns. The workflow uses only `actions/checkout`, `actions/setup-node` and `actions/dependency-review-action`, each written as `uses: actions/checkout@<40-char sha> # v6.x.y` so a human can read the version.

With `selected`, GitHub also always allows actions from repositories the owner account owns; the refusal message says so ("owned by andrii-maglovanyi or created by GitHub").

*Why pin by SHA:* a tag can be moved to different code after you've reviewed it; a commit SHA can't. Dependabot keeps the SHAs and the version comments current (§5).

*Alternative:* allow verified Marketplace creators too. Rejected: no third-party action is needed yet. Adding one later means adding a pattern and saying why.

### 5. Dependabot version updates; no OpenSpec in CI

`.github/dependabot.yml`:

```
npm (directory /), weekly, group "npm-minor-patch" (minor + patch)
  ignore: typescript (major), @types/node (major)
github-actions (directory /), weekly, group "actions" (all)
```

One root entry covers every npm workspace, because they share one lockfile. Majors other than the ignored ones arrive as their own PRs, since they're the ones that tend to break.

The ignored packages match deliberate pins: TypeScript `~6.0` waits for typescript-eslint, and `@types/node` tracks Node 26.

**OpenSpec validation is left out of CI.** At apply, installing `@fission-ai/openspec@2.3.0` as a devDependency brought in `skills 1.9.0 → tar 7.5.24`, which `npm audit` reports as high severity (`tar <=8.0.1`, about 22 advisories). `tar` is fixed from 8.0.2, but every `skills` version up to 1.10.1 requires `tar ^7.5.22`, and OpenSpec 2.4.1 has the same chain, so no upstream fix exists yet. The PR adding it would fail its own dependency review.
What's lost is small: main specs change only when a change is archived, and `openspec archive` (and the sync step, which runs `openspec validate --specs`) rejects invalid deltas before they reach `openspec/specs/`. Change artifacts in progress aren't validated automatically, so run `openspec validate --all --strict` after editing them.
*Alternatives considered:* an npm `overrides` entry forcing `tar ^8.1.8` (untested major bump under `skills`); allow-listing the advisories in dependency review (weakens the check); `npx` in the workflow (hides the same code from review). Revisit when `skills` moves to `tar` 8 (backlog).

### 6. How new services join

- New TypeScript workspace: add it to root `workspaces` with `test` and `typecheck` scripts. CI and lint pick it up with no workflow change.
- Go or Python service: its own change adds a job (`setup-go` / `setup-python`, both GitHub-created), with a path filter if it is slow. Once there is more than one job that can be skipped, add a final `ci-ok` job that `needs:` all of them and fails if any failed, and make that the single required check instead of listing every job.

## Risks / Trade-offs

- [The ruleset PUT replaces all rules; a mistake drops existing protection] → Read the ruleset first, send the full list, read it back and compare (task 4.3).
- [`sha_pinning_required` might also block GitHub-managed CodeQL default setup] → Turn on default setup after the restriction and confirm its first run succeeds; if it's blocked, report it before changing anything else.
- [Dependency review needs the dependency graph] → It's on by default for public repos; the proving PR in task 2.3 shows whether the check works.
- [Proving the checks can fail needs throwaway commits on a draft PR] → Push them to a separate `ci-proof/*` branch, never to `change/add-ci`, and delete the branch and close the PR afterwards.
- [An invalid spec can reach `main` because CI doesn't validate specs] → `openspec archive` validates before merging specs, and code review reads the spec diff.
- [Node 26 install fails in CI if setup-node can't find the version] → setup-node fails the job (no silent fallback); verified by the first run.

## Migration Plan

1. Merge PR #3, then rebase `change/add-ci` on `main`.
2. Land the workflow and Dependabot config through this change's PR; the checks run on that PR before they are required.
3. Apply the repo settings in order: Actions restriction, CodeQL default setup, then the ruleset rules (they need the check names from step 2).
4. Rollback: delete the two rules from the ruleset and set `allowed_actions: all`; the workflow files can stay without effect on merging.
