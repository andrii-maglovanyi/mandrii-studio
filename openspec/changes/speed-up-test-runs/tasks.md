# Tasks

Before every studio page-test run, mutation checks included: rebuild (`npx next build` in `studio/`) and free ports 4020-4021 and 3200-3207. Run repo-wide test jobs one at a time. "Red" means an assertion failure, never a missing module or route error.

## 1. Parallel workspace suites

- [x] 1.1 Create `packages/workspace-tests` (private, `vitest` and `@types/node` at the versions the other packages use, `tsconfig.json` extending the base) with a runner that takes a list of suites. Start with failing tests in `src/run.test.ts`: two suites both run and each output is printed as one block under its name while both print at the same time; one failing suite doesn't stop the other, is named in the summary, and gives a non-zero exit; a command that can't start counts as failed with its error shown. Verify red against a stub that returns wrong results, then green; lint and typecheck pass.
- [x] 1.2 Add workspace listing from `npm query .workspace` and interruption handling. Start with failing tests: a workspace without `test` isn't run; a listing that fails or returns output that isn't a list of workspaces prints the error, starts no suite and exits non-zero; after SIGTERM, a suite whose command started a child listening on a port leaves neither process running and the port closed, and the runner exits non-zero (the test waits until the port answers before signalling). Verify red, then green.
- [x] 1.3 Point the root `test` script at the runner (`node packages/workspace-tests/src/main.ts`). Verify: `npm test` passes with every suite in the summary; a temporary failing assertion in `packages/slug` makes `npm test` exit non-zero while the other suites finish (then restore it); a run interrupted with Ctrl+C after 4010, 4020, 3100 and 3200 are listening leaves nothing listening on 4010, 4020-4021, 3100-3102 or 3200-3207. Record the full run's time.

## 2. Holds instead of fixed waits

- [x] 2.1 Start with failing tests: `studio/e2e/fake-api.test.ts` (request-only: a held action is answered only after release; release drains two held actions one at a time in arrival order and answers after both; release with nothing held answers 200; reset with a held action closes it, restores the store, and a later release changes nothing; a release from cleanup answers an action a test left held), and one representative test in `publish.test.ts` ("a busy row has its menu disabled while other rows stay usable") converted to hold, check, release, with an `afterEach` release. Verify red because nothing is held. Then add `__hold`, `__release` and the cancelling `__reset` to `studio/e2e/fake-api.ts`; green.
- [x] 2.2 Convert the rest of `publish.test.ts` and `delete.test.ts` from `__delay` to hold and release, with an `afterEach` release in each file and no assertion changed. Where a check needs the request to have reached the API, wait for it in the request log first. Verify green, then red against a rebuilt mutation for each "while it waits" behaviour (the row not marked busy, its menu not disabled, the optimistic status not shown, a result arriving with a dialog open moving focus); restore, rebuild, green.
- [x] 2.3 Convert `editor-publish.test.ts`, `editor-new.test.ts`, `editor-save.test.ts` and `editor-a11y.test.ts` the same way. Verify green, then red against rebuilt mutations (Publish not disabled while publishing, the title and body not read-only while a new post is created, Save not disabled while saving so a second Cmd+S writes again, the note skipping Saving…); restore, rebuild, green.
- [x] 2.4 Start with failing tests: list-hold cases in `fake-api.test.ts` (a held `GET /studio/posts` is answered only after `__list-release`, two in order) and the race test in `search.test.ts` converted to hold, type `b`, wait for `?q=seab` in the log, delete the letter, wait for the later `?q=sea`, release. Verify red because nothing is held, then add `__list-hold` and `__list-release`; green; red against a rebuilt mutation that drops the stale-search check; restore, rebuild, green.
- [x] 2.5 Make the reload test in `editor-leave.test.ts` wait for the `dialog` event instead of a 2 s reload timeout, and remove `__delay` and `__list-delay` from the fake API and the comments that describe them. Verify: red against a rebuilt mutation that removes the `beforeunload` guard; restore, rebuild, green; `grep -rn "__delay\|__list-delay\|reload({ timeout" studio/e2e` finds nothing; the full studio suite passes. Record the studio page-test time.

## 3. Two studio workers

- [x] 3.1 Start with the failing probe: `studio/e2e/isolation.test.ts` as its own project that the main project depends on (two tests in parallel mode, ready-file barriers, `?q=probe-<index>` markers, skipped below two workers). Verify red with `--workers=2` against today's shared servers. Then add `slotServers`, both slots in `webServer`, `fakeApi`, `servers` and `use.baseURL` from `TEST_PARALLEL_INDEX`, and `workers: 2`. Verify: probe green and the full studio suite passes on two workers; then red against two rebuilt mutations (both workers on slot 0's servers; only `baseURL` on slot 0's studio); restore, rebuild, green. Record the studio page-test time.
- [x] 3.2 Update `studio/README.md` (ports per worker, why two workers, the probe and what it guards), the config's comments, and `docs/backlog.md`: remove "Faster full test runs" and add the follow-ups (a database per API test worker; workers for the web page tests), each with this change's numbers. Verify the README's ports match the config.

## 4. Whole-run checks

- [x] 4.1 Run `npm run lint && npm run typecheck && npm test` three times in a row; all pass. Record the three times in the PR description.
- [x] 4.2 Run `openspec validate speed-up-test-runs --strict` and confirm `git diff main --name-only` touches no production code under `api/src`, `web/src` or `studio/src`.
- [ ] 4.3 Push the branch and compare CI's `npm test` step with run 52862381013 (6 min 45 s). If two studio workers are slower or flaky in CI, ask the owner before setting `workers: process.env.CI ? 1 : 2`, which needs a design.md §4 update; CI passes.

## Workflow follow-up

- `requesting-code-review`, then `openspec-archive-change`, then `finishing-a-development-branch`.
