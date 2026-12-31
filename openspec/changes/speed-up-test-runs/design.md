# Design

## Context

See proposal.md for the numbers. The state that shapes the approach:

- `npm test` is `npm run test --workspaces --if-present`. npm runs workspaces one after another and has no parallel option.
- The suites share nothing at run time. The API uses the Postgres test database `mandrii_test`. Web page tests use a fake API on 4010 and Next servers on 3100-3102. Studio page tests use a fake API on 4020 and studio servers on 3200-3203. Each Next app builds into its own `.next/`.
- Studio page tests run on one worker because they share the fake API's request log (`GET /__requests`) and its stateful `/actions/` list (`studio/playwright.config.ts`). Each studio server's `API_URL` is fixed when it starts, so a worker can't be given its own data through the same server.
- In the timed studio run (446 tests, 218 s), the median test took 0.25 s. 42 tests took over 1 s, 87 s in total. The fixed waits in them add up to about 42 s: `__delay` of 400 to 3000 ms in `publish.test.ts`, `delete.test.ts`, `editor-publish.test.ts`, `editor-new.test.ts`, `editor-save.test.ts` and `editor-a11y.test.ts`; `__list-delay` of 1500 ms in `search.test.ts`; and a 2 s reload timeout in `editor-leave.test.ts`. The slowest test is "a delete the API never answers…" (8.9 s), which waits for the studio's 8 s API timeout.
- CI runs on `ubuntu-latest` (4 vCPUs, 16 GB). The owner's Mac has 8 cores and 32 GB.

## Goals / Non-Goals

**Goals:**
- A full local run in about 2.5 min, and CI's `npm test` step well under its current 6 min 45 s.
- Every test asserts what it asserts today. A test changes only how it waits and which servers it reaches.
- No new flakiness. Three full runs in a row pass locally, and CI passes.

**Non-Goals:**
- Faster API or web suites. Each takes about 70 s, under the studio suite even after this change, so neither is on the critical path.

## Decisions

### 1. A small runner of our own, no new dependency

The runner is a private workspace, `packages/workspace-tests`, with a TypeScript entry point that Node 26 runs directly (type stripping, as `studio/e2e/fake-api.ts` already does). The root script becomes `"test": "node packages/workspace-tests/src/main.ts"`. The runner:

1. Lists workspaces with `npm query .workspace`. That is npm's own view of the root `workspaces` globs, so a new workspace needs no change, and it gives each workspace's `scripts`. Workspaces without `test` are skipped, as `--if-present` does today. If the listing fails, its output isn't a JSON list of workspaces, or no workspace has a `test` script, the runner prints the error and exits 1 before starting any suite, so it never passes on an incomplete set or on no tests at all.
2. Starts `npm run test -w <name>` for each at once, with stdout and stderr merged into one buffer per suite.
3. Prints one line naming every suite when they start, and each suite's buffered output when it ends, under a `── <name>` header and closed by its result and time (`passed: <name> (<n> s)`), so a long run shows which suites have finished.
4. Prints a summary (name, passed or failed, seconds) and exits 1 if any suite failed or couldn't start.
5. On Ctrl+C or SIGTERM, stops every child's process tree, then exits non-zero (130 or 143). Each child starts as the leader of its own process group (`detached: true`), and the runner signals the whole group (`process.kill(-pid)`). The signal is SIGINT, as Ctrl+C in a terminal sends it, because Playwright stops its web servers, which lead process groups of their own, only on SIGINT; on SIGTERM it exits and leaves them running (found during apply, task 1.3). The runner then waits until each group is empty, even when the suite's own process has already exited, and sends one SIGKILL to whatever is left after 5 s. Once a group has gone it sends nothing more to it, since the system may give its number to a new group. Output is decoded as a UTF-8 stream, so a character split between two chunks stays whole.

As a workspace it gets lint, `tsc` and Vitest tests like `packages/slug`. Its tests spawn real tiny commands (`node -e …`) through an injectable list of suites and an injectable workspace listing, so the output-block, exit-code, discovery-error and interruption rules are tested on real processes. The interruption test starts a suite whose command starts its own child, which listens on a free port, waits until that port answers, signals the runner, and checks that the port is closed and both processes are gone.

Alternatives:
- `concurrently` or `npm-run-all2`: well-known, but a new dependency, and their default output interleaves lines with a prefix, which is hard to read when a 446-test suite fails. Buffered blocks need their options anyway.
- Turborepo or Nx: they add task caching and a task graph. That is more machinery than one parallel step for a solo repo.
- CI matrix jobs: they parallelise only CI, not the owner's local runs. They would also change the required check name `checks` in the ruleset.
- A `scripts/` file at the root: the root has no `tsconfig.json`, so lint's type-aware rules and `npm run typecheck` wouldn't cover it without new root config. A workspace follows the existing pattern.

Buffered output means a suite shows nothing until it ends (at most about 2 min). The start line and each suite's result line cover progress. When a single suite needs to be watched live, `npm test -w <name>` still works as before.

### 2. Lint and typecheck stay in sequence before the tests

`npm run typecheck` runs `next typegen` in `web/` and `studio/`, which rewrites `.next/types`. Lint's type-aware rules read those files through each app's `tsconfig.json`, and each `next build` in the tests rewrites them again. Running these at the same time would risk a read of a half-written file, which fails as a type error that isn't there. The saving would be about 8 s (typecheck) to 26 s (both beside the tests), so the developer command stays `npm run lint && npm run typecheck && npm test`, and CI keeps its separate steps, which name the failed step.

### 3. A hold in the fake API instead of fixed delays

Each fixed `__delay` keeps an action's answer back long enough for the test to check the page while it waits ("busy", "Saving…", disabled buttons). The time is a guess. It is too long on a fast machine, which wastes about 42 s, and it can be too short on a loaded one, where the answer arrives before the check. Running suites and workers at the same time adds load, so shortening the delays (the backlog's step 2) would make that second risk worse.

Instead, the `/actions/` API gets a hold:

- `POST /actions/__hold`: from now on, action requests (the ones `__delay` delays today, in `action()`) are put in a pending list in arrival order, before they read or change the store.
- `POST /actions/__release`: stops holding and drains the pending list one request at a time, in arrival order: each request is handled to the end (store changed, answer sent) before the next starts. It answers only after the list is empty, so a test that awaits it sees the final state. With nothing held it does nothing and still answers 200, so it is safe to call twice and from cleanup.
- `POST /actions/__reset`: stops holding, then cancels every pending request without handling it (its connection is closed, so the studio sees a failed request at once instead of waiting 8 s), then restores the store. A cancelled request can't change the store later, because it never reaches the handler.

A test holds, triggers the action, makes its checks while the page waits, then releases and checks the result. Where a test must know the request reached the API before it acts (for example, a dialog opened "while Plans waits"), it waits for the recorded request with `expect.poll`, as tests already do with `recordedRequests`. Every file that holds adds `test.afterEach` that calls `__release`, so a failed assertion doesn't leave a held request behind. The next test's `beforeEach` reset cancels anything that still arrives. `__delay` is removed once no test uses it.

The hold isn't unlimited: the studio's own API timeout (8 s, §5) still ends a request held longer. That is a far larger window than the 400 to 3000 ms the delays gave, and it doesn't shrink under load, because no check races a timer the test chose.

The fake API's own behaviour gets a request-only Playwright file, `studio/e2e/fake-api.test.ts` (no page, a few ms per test): a held request is answered only after release; release drains two held requests in order; release with nothing held answers 200; reset with a held request leaves the store at its initial state, closes that request, and later releases change nothing; and a release from cleanup, after a test left a request held, answers it.

`__list-delay` in `search.test.ts` becomes the same hold for the main API's `GET /studio/posts` (`__list-hold` and `__list-release`, with no store to change). The race test holds, types `b`, waits until `?q=seab` is recorded, deletes the letter, waits until the later `?q=sea` is recorded too, and only then releases, so both navigations are in flight at once. Release drains them in order: `?q=seab` is answered first, as with the equal delays today. Its `afterEach` release stays as cleanup.

The reload test in `editor-leave.test.ts` dismisses the leave prompt from a `dialog` handler and waits with `expect.poll` until it has seen it, instead of a reload that times out after 2 s.

One test keeps a bounded wait: "Posts does nothing while a new post is created". A click the guard swallows sends no request and changes nothing, so there is no event to wait for. The test holds the create, clicks Posts, waits 500 ms and checks the address is still `/posts/new` before it releases. A link the guard let through would have left by then: with the guard bypassed in a rebuilt studio, the test failed 5 runs out of 5 (without the window it passed 5 out of 5, because the create's own address change could hide the navigation).

Alternative: shorter fixed delays (a few hundred ms, the backlog's wording). Fewer edits, but every assertion still races a timer, and the margin shrinks as load grows.

### 4. Two studio workers, each with its own servers

Playwright 1.66.1 loads the config again in each worker process, with `TEST_PARALLEL_INDEX` already set, so values the config works out from it, `use.baseURL` included, are the worker's own. Measured during apply: worker 0 got `baseURL` 3200 and worker 1 got 3204. (The plan review had expected the main process's `use` to reach every worker unchanged, which would have needed a fixture; that turned out not to happen, and the fixture was dropped.) Playwright's docs don't promise this behaviour, so the isolation probe below guards it: `@playwright/test` is pinned to exactly 1.66.1, and an upgrade that changed it would fail the probe before any other file runs.

- **Addresses per slot.** `playwright.config.ts` has `slotServers(n)`: slot `n` has a fake API on `4020 + n` and studio servers on `3200 + 4n` to `3203 + 4n` (posts, empty, unreachable, actions). `fakeApi`, `servers` and `use.baseURL` come from `slotServers(TEST_PARALLEL_INDEX)`, with slot 0 in the main process, which uses them only to list servers. `webServer` lists both slots, 10 processes: fake APIs on 4020-4021 and studio servers on 3200-3207. `workers: 2` and `fullyParallel: false`, so a file's tests still run in order on one worker, as today.
- **Tests mostly don't change.** Tests and helpers already import `fakeApi` and `servers` from the config (about 140 uses) and set `test.use({ baseURL: servers.actions })` where they need another server, so both follow the worker without an edit. One file had its own address: `host.test.ts` sent requests to port 3200 by hand, so on worker 1 it reached worker 0's studio and read the wrong request log. It takes its address from `servers.posts` now, and an accepted host is also checked in this worker's log (code review).
- **Editor tests wait for hydration.** Two workers beside the other suites load the machine, and React can then hydrate the editor after the load event and after `networkidle`. Text typed before that lands in the server-rendered field, in front of its text, which turned "Cmd+S and Ctrl+S save from the body" red on CI. `e2e/hydration.ts` waits until React has marked the field with its props, and the editor tests call it after opening a page they type into. Under 16x CPU throttling the test failed 5 runs out of 5 with `networkidle` alone and passed 10 out of 10 with the hydration wait.
- **An isolation probe, run first.** `studio/e2e/isolation.test.ts` is its own Playwright project, a dependency of the main one, so it runs on both workers before any other file. Its file runs in parallel mode with two tests. Each test writes a ready file named by its `parallelIndex` into the project's output folder and waits until both indexes' files exist. That barrier only opens when the two tests run at the same time, so on two different workers; if they can't, it times out and fails instead of passing. Each then loads `/?q=probe-<index>` through its `baseURL` (the page asks its API for `?q=probe-<index>`), waits at a second barrier until both have loaded, and reads its own fake API's request log. It must hold its own marker and no marker of the other index. With both slots on one fake API, or with `baseURL` pointing worker 1 at slot 0's server, each log holds the other's marker or lacks its own, so the probe fails every time, not only when two files happen to collide. When the run has fewer than two workers the probe is skipped, because there is nothing to isolate.

The fake API stays one file. Each process has its own request log and its own `/actions/` list, so no prefixes are needed.

Alternatives:
- One fake API with a path prefix per worker (`/w1/actions/…`, the backlog's wording). Every studio server's `API_URL` is fixed when it starts, so each worker would still need its own studio servers. One fake API process per worker is simpler and needs no change to the fake API.
- A worker-scoped fixture that sets `baseURL` from `workerInfo.parallelIndex`, the documented way. Tried during apply: it needed every test file to import its own `test` and a lint rule to keep it that way, to guard the same behaviour the probe already guards end to end.
- Worker-scoped fixtures that also start the servers. That is more code, and each worker would start five servers during its run instead of once before it.
- More than two workers. Each slot adds four Next servers (about 150 MB each) and a Chromium. Two workers give most of the gain, CI has 4 vCPUs, and the API and web suites run beside it. More workers can be measured later.

### 5. The 8 s API timeout stays

The backlog suggested an environment variable that shortens the studio's API timeout for the actions test server, so the "never answers" delete test takes about 1 s instead of 9 s. A held answer (§3) must stay inside the timeout, or the studio gives up while a test is still checking the busy page. A timeout short enough to save time would make those tests race it again. Giving the hang test a fifth server with a short timeout would cost a server per worker, and either way production code would read a setting that exists only for tests. With two workers the 9 s test runs beside other tests, so it costs about 4.5 s of wall time. It stays as it is.

### 6. Proof that tests still guard what they did

- Runner: its Vitest tests are written first, run red, then green.
- Holds: the fake API's own tests (§3) and one representative test per hold (an action hold and the list hold) are written first and run red with an assertion failure because the answer wasn't held (for example, the row is no longer busy, or the result toast is already shown), before the hold exists.
- Converted tests: once converted, each group of tests is shown red against a mutation that breaks what it checks while the answer waits (for example, the row isn't marked busy, or Publish stays enabled). The studio is rebuilt after each mutation and again after the file is restored. Each file gets at least one mutation, and every distinct "while it waits" behaviour gets one, run repeatedly (`--repeat-each`) where the result could depend on timing. Mutations are listed in each task's commit message.
- Worker isolation: the probe (§4) is written first and run red with `--workers=2` against today's shared servers. After the change it passes, and two rebuilt mutations turn it red again: both workers on slot 0's servers (`fakeApi` and `baseURL`), as a worker that didn't load the config again would have, and only `baseURL` on slot 0's studio, as the main process's `use` reaching every worker unchanged would.
- Stability: three full `npm run lint && npm run typecheck && npm test` runs in a row pass locally, and CI passes. Times are recorded in the PR description.

## Risks / Trade-offs

- [Load from running everything at once makes timing-sensitive tests flaky] → The fixed delays become holds (§3) before the workers go to two, and stability is checked with three runs in a row. Tests that use Playwright's page clock don't depend on load.
- [CI's 4 vCPUs are slower with two studio workers beside the API and web suites] → The CI time is compared with run 52862381013. If two workers are slower or flaky there, the owner decides from that measurement (task 4.3) whether CI uses one (`workers: process.env.CI ? 1 : 2`); the parallel suites apply either way.
- [Buffered output hides a hung suite] → Each suite keeps its own timeouts (Vitest's, Playwright's), and the suites whose result line hasn't been printed yet are the ones still running.
- [New ports 4021 and 3204-3207 are taken on the owner's machine] → Playwright fails to start with a port-in-use error, as it does today for 3200-3203. `studio/README.md` lists the ports.
- [Ctrl+C leaves orphaned Next servers holding ports] → The runner stops each child's process group and waits until it is empty (§1). Tests cover a server that keeps the suite's output, one that leaves it, one that ignores the signal, and a Playwright-like suite whose servers lead their own groups.

## Migration Plan

Developer commands are unchanged. Rollback is reverting the commits. Each step (runner, holds, workers) is its own task group and can be reverted alone.
