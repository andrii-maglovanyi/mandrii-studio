# Tasks

## 1. Dependency

- [x] 1.1 After the user approves it, install `eslint-plugin-sonarjs` at exact version `4.2.3` as a root devDependency (design §4). Verify `npm ls eslint-plugin-sonarjs` shows 4.2.3 using the existing `typescript@6.0.3`, `npm audit` reports 0 vulnerabilities, and `npm install-scripts ls` reports no unreviewed install scripts.

## 2. Rules

- [x] 2.1 Start red: add `sonarjs.configs.recommended` to `eslint.config.js` (design §1), then run `npm run lint` and verify it fails with exactly the 2 `sonarjs/no-alphabetical-sort` errors at `api/src/posts/posts.test.ts:36` and `:52`. Commit and push to the change's draft PR, and verify the `checks` job fails at `npm run lint` on that run.
- [x] 2.2 Make it green: replace both `.sort()` calls with `.toSorted((a, b) => a.localeCompare(b))` (design §3). Verify `npm run lint` exits 0, `npm test` passes all 62 tests, `npm run typecheck` exits 0, and the PR's `checks` job passes.

## 3. Docs

- [x] 3.1 In `README.md` "Checks and CI", say that lint includes SonarSource's rules (`eslint-plugin-sonarjs`, recommended set) and that turning a rule off needs a comment with the reason. In `docs/backlog.md`, remove the "Next change after add-ci" sonarjs entry and add its TypeScript-range caveat to the TypeScript 7 entry. Verify by reading both files.

## 4. Integration check

- [x] 4.1 From the repo root run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `openspec validate --all --strict` (all exit 0), and verify the PR shows `checks`, `dependency-review` and CodeQL passing.

## Workflow follow-up

- Run `requesting-code-review` on the branch commits.
- Archive the change with `openspec-archive-change`.
- Finish with `finishing-a-development-branch`.
