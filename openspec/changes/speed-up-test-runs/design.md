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

1. Lists workspaces with `npm query .workspace`. That is npm's own view of the root `workspaces` globs, so a new workspace needs no change, and it gives each workspace's `scripts`. Workspaces without `test` are skipped, as `--if-present` does today.
2. Starts `npm run test -w <name>` for each at once, with stdout and stderr merged into one buffer per suite.
3. Prints a one-line notice when each suite starts and ends (so a long run shows progress), and the suite's buffered output when it ends, under a `── <name>` header.
4. Prints a summary (name, passed or failed, seconds) and exits 1 if any suite failed or couldn't start.
5. On Ctrl+C or SIGTERM, stops every child's process tree (each child is a process group leader, so Playwright's web servers stop too), then exits non-zero.

As a workspace it gets lint, `tsc` and Vitest tests like `packages/slug`. Its tests spawn real tiny commands (`node -e …`) through an injectable list of suites, so the order, exit-code and output-block rules are tested for real.

Alternatives:
- `concurrently` or `npm-run-all2`: well-known, but a new dependency, and their default output interleaves lines with a prefix, which is hard to read when a 446-test suite fails. Buffered blocks need their options anyway.
- Turborepo or Nx: they add task caching and a task graph. That is more machinery than one parallel step for a solo repo.
- CI matrix jobs: they parallelise only CI, not the owner's local runs. They would also change the required check name `checks` in the ruleset.
- A `scripts/` file at the root: the root has no `tsconfig.json`, so lint's type-aware rules and `npm run typecheck` wouldn't cover it without new root config. A workspace follows the existing pattern.

Buffered output means a suite shows nothing until it ends (at most about 2 min). The start and end notices cover progress. When a single suite needs to be watched live, `npm test -w <name>` still works as before.

### 2. Lint and typecheck stay in sequence before the tests

`npm run typecheck` runs `next typegen` in `web/` and `studio/`, which rewrites `.next/types`. Lint's type-aware rules read those files through each app's `tsconfig.json`, and each `next build` in the tests rewrites them again. Running these at the same time would risk a read of a half-written file, which fails as a type error that isn't there. The saving would be about 8 s (typecheck) to 26 s (both beside the tests), so the developer command stays `npm run lint && npm run typecheck && npm test`, and CI keeps its separate steps, which name the failed step.

### 3. A hold in the fake API instead of fixed delays

Each fixed `__delay` keeps an action's answer back long enough for the test to check the page while it waits ("busy", "Saving…", disabled buttons). The time is a guess. It is too long on a fast machine, which wastes about 42 s, and it can be too short on a loaded one, where the answer arrives before the check. Running suites and workers at the same time adds load, so shortening the delays (the backlog's step 2) would make that second risk worse.

Instead, the `/actions/` API gets two routes:
- `POST /actions/__hold`: from now on, action answers wait (the same answers `__delay` delays today, in `action()`).
- `POST /actions/__release`: answers everything held, in arrival order, and stops holding.

`__reset` also releases. A test holds, triggers the action, makes its checks while the page waits, then releases and checks the result. Where a test must know the request reached the API before it acts (for example, a dialog opened "while Plans waits"), it waits for the recorded request with `expect.poll`, as tests already do with `recordedRequests`. `__delay` is removed once no test uses it.

`__list-delay` in `search.test.ts` gets the same hold for `GET /studio/posts` (`__list-hold` and `__list-release`). The race test keeps its order: it holds, types, sees `?q=seab` requested, deletes the letter, then releases.

The reload test in `editor-leave.test.ts` waits for the `dialog` event (`page.waitForEvent('dialog')`) and dismisses it, instead of a reload that times out after 2 s.

Alternative: shorter fixed delays (a few hundred ms, the backlog's wording). Fewer edits, but every assertion still races a timer, and the margin shrinks as load grows.

### 4. Two studio workers, each with its own servers

Playwright sets `TEST_PARALLEL_INDEX` (0 or 1) in each worker process. It is stable for the worker's slot, and a worker started again after a failure gets the same index. `playwright.config.ts` reads it once:

```ts
const slot = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
export const fakeApi = `http://127.0.0.1:${4020 + slot}`;
export const servers = { posts: `http://127.0.0.1:${3200 + 4 * slot}`, … };
```

Tests already import `fakeApi` and `servers` from the config (about 140 uses), so they need no edit. In the main process the index is unset, and `webServer` lists both slots' servers, 10 processes: a fake API on 4020 and 4021, and studio servers on 3200-3203 and 3204-3207. `use.baseURL` comes from the same `servers.posts`. `workers: 2` and `fullyParallel: false`: files are shared between the workers, and tests inside a file still run in order on one worker, as they do today.

The fake API stays one file. Each process has its own request log and its own `/actions/` list, so no prefixes are needed.

Alternatives:
- One fake API with a path prefix per worker (`/w1/actions/…`, the backlog's wording). Every studio server's `API_URL` is fixed when it starts, so each worker would still need its own studio servers. One fake API process per worker is simpler and needs no change to the fake API.
- Worker-scoped fixtures that start the servers. That is more code, and each worker would start five servers during its run instead of once before it.
- More than two workers. Each slot adds four Next servers (about 150 MB each) and a Chromium. Two workers give most of the gain, CI has 4 vCPUs, and the API and web suites run beside it. More workers can be measured later.

### 5. The 8 s API timeout stays

The backlog suggested an environment variable that shortens the studio's API timeout for the actions test server, so the "never answers" delete test takes about 1 s instead of 9 s. A held answer (§3) must outlast the timeout, or the studio gives up while a test is still checking the busy page. A timeout short enough to save time would make those tests race it again. Giving the hang test a fifth server with a short timeout would cost a server per worker, and either way production code would read a setting that exists only for tests. With two workers the 9 s test runs beside other tests, so it costs about 4.5 s of wall time. It stays as it is.

### 6. Proof that tests still guard what they did

- Runner: its Vitest tests are written first, run red, then green.
- Converted tests: once converted, each group of tests is shown red against a mutation that breaks what it checks while the answer waits (for example, the row isn't marked busy, or Publish stays enabled). The studio is rebuilt after each mutation and again after the file is restored. Each file gets at least one mutation, and every distinct "while it waits" behaviour gets one. Mutations are listed in each task's commit message.
- Worker isolation: with both slots forced to the same fake API (slot 0), the tests that read the request log or change `/actions/` posts fail when run with two workers. With their own servers they pass. This is the mutation for §4.
- Stability: three full `npm run lint && npm run typecheck && npm test` runs in a row pass locally, and CI passes. Times are recorded in the PR description.

## Risks / Trade-offs

- [Load from running everything at once makes timing-sensitive tests flaky] → The fixed delays become holds (§3) before the workers go to two, and stability is checked with three runs in a row. Tests that use Playwright's page clock don't depend on load.
- [CI's 4 vCPUs are slower with two studio workers beside the API and web suites] → The CI time is compared with run 52862381013. If two workers are slower or flaky there, the owner decides from that measurement (task 4.3) whether CI uses one (`workers: process.env.CI ? 1 : 2`); the parallel suites apply either way.
- [Buffered output hides a hung suite] → Each suite keeps its own timeouts (Vitest's, Playwright's), and the start and end notices show which suite is still running.
- [New ports 4021 and 3204-3207 are taken on the owner's machine] → Playwright fails to start with a port-in-use error, as it does today for 3200-3203. `studio/README.md` lists the ports.
- [Ctrl+C leaves orphaned Next servers holding ports] → The runner stops each child's process group (§1), and a test covers it.

## Migration Plan

Developer commands are unchanged. Rollback is reverting the commits. Each step (runner, holds, workers) is its own task group and can be reverted alone.
