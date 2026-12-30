# Tasks

Before every studio page-test run, mutation checks included: rebuild (`npx next build` in `studio/`) and free ports 4020-4021 and 3200-3207. Run repo-wide test jobs one at a time.

## 1. Parallel workspace suites

- [ ] 1.1 Create `packages/workspace-tests` (private, `vitest` and `@types/node` at the versions the other packages use, `tsconfig.json` extending the base) with a runner that takes a list of suites. Start with failing tests in `src/run.test.ts`: two suites both run and both outputs are printed as whole blocks under their names while they print at the same time; one failing suite doesn't stop the other, is named in the summary, and gives a non-zero exit; a command that can't start counts as failed with its error shown. Verify red with assertion failures against a stub, then green; lint and typecheck pass.
- [ ] 1.2 Add workspace listing from `npm query .workspace` (skip workspaces without `test`) and stopping every child's process group on SIGINT and SIGTERM. Start with failing tests: a workspace without `test` isn't run; after SIGTERM, a child that started its own child process leaves neither running. Verify red, then green.
- [ ] 1.3 Point the root `test` script at the runner (`node packages/workspace-tests/src/main.ts`). Verify: `npm test` passes with every suite listed in the summary; a temporary failing assertion in `packages/slug` makes `npm test` exit non-zero while the other suites finish (then restore it); Ctrl+C during a run leaves no listener on 3100-3102 or 3200-3207. Record the full run's time.

## 2. Holds instead of fixed waits

- [ ] 2.1 Add `POST /actions/__hold` and `POST /actions/__release` to `studio/e2e/fake-api.ts` (`__reset` releases too), and convert `publish.test.ts` and `delete.test.ts` from `__delay` to hold and release, with no assertion changed. Verify: both files pass, then each is red against a rebuilt mutation for every "while it waits" behaviour they check (the row not marked busy, its menu not disabled, the optimistic status not shown, a result arriving with a dialog open). Restore, rebuild, green.
- [ ] 2.2 Convert `editor-publish.test.ts`, `editor-new.test.ts`, `editor-save.test.ts` and `editor-a11y.test.ts` the same way. Verify: they pass, then are red against rebuilt mutations (Publish not disabled while publishing, the title and body not read-only while a new post is created, Save not disabled while saving so a second Cmd+S writes again, the note skipping Saving…). Restore, rebuild, green.
- [ ] 2.3 Replace `__list-delay` with `__list-hold` and `__list-release` in `search.test.ts`, keeping the race's order (hold, type, see `?q=seab` requested, delete the letter, release), and make the reload test in `editor-leave.test.ts` wait for the `dialog` event instead of a 2 s reload timeout. Remove `__delay` and `__list-delay` from the fake API and the comments that describe them. Verify: red against rebuilt mutations (the stale-search check removed; the `beforeunload` guard removed), restore, rebuild, green; `grep -rn "__delay\|__list-delay\|reload({ timeout" studio/e2e` finds nothing; the full studio suite passes. Record the studio page-test time.

## 3. Two studio workers

- [ ] 3.1 In `studio/playwright.config.ts`, derive `fakeApi`, `servers` and `baseURL` from `TEST_PARALLEL_INDEX`, list both slots' servers in `webServer` (4020-4021, 3200-3207), and set `workers: 2`. Verify: the full studio suite passes on two workers; then, as the isolation mutation, force both slots onto slot 0's servers and watch the request-log and `/actions/` tests fail with two workers; restore, green. Record the studio page-test time.
- [ ] 3.2 Update `studio/README.md` (ports per worker, why two workers), the config's comments, and `docs/backlog.md`: remove "Faster full test runs" and add the follow-ups (a database per API test worker; workers for the web page tests), each with this change's numbers. Verify the README's ports match the config.

## 4. Whole-run checks

- [ ] 4.1 Run `npm run lint && npm run typecheck && npm test` three times in a row; all pass. Record the three times in the PR description.
- [ ] 4.2 Run `openspec validate speed-up-test-runs --strict` and confirm `git diff main --name-only` touches no production code under `api/src`, `web/src` or `studio/src`.
- [ ] 4.3 Push the branch and compare CI's `npm test` step with run 52862381013 (6 min 45 s). If two studio workers are slower or flaky in CI, ask the owner before setting `workers: process.env.CI ? 1 : 2`, which needs a design.md §4 update; CI passes.

## Workflow follow-up

- `requesting-code-review`, then `openspec-archive-change`, then `finishing-a-development-branch`.
