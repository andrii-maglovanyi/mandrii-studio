# Proposal

## Why

A full `npm run lint && npm run typecheck && npm test` takes about 6.5 minutes. Every suite runs one after another, and the studio's page tests spend about 42 s on fixed waits. In CI, `npm test` alone took 6 min 45 s on `main` (run 52862381013, 2026-12-30), and the whole job took 8 min 11 s against its 10-minute timeout. Every task in a change waits for the full suite before it is committed, so the runs slow down all development. This is the "Faster full test runs" item in `docs/backlog.md`. The owner chose on 2026-12-30 to do it as a separate change after the post editor.

Measured on 2026-12-30 at `main` 2a83ffa, one suite at a time on the owner's Mac (8 cores):

| Step | Time |
|---|---|
| `npm run lint` | 18 s |
| `npm run typecheck` | 8 s |
| API (`npm test -w api`, 895 tests) | 66 s |
| Web (45 unit tests, build, 48 page tests) | 72 s |
| Studio (255 unit tests 1 s, build 5 s, 446 page tests 218 s) | about 225 s |
| Packages (`api-client`, `slug`) | 1 s |

## What Changes

- **`npm test` runs the workspaces' suites at the same time.** A small runner in the repo starts each workspace's `test` script in parallel. It prints each suite's whole output when that suite ends, so outputs don't interleave. It ends with a summary of each suite's result and time, and fails if any suite failed or the workspaces couldn't be listed. Ctrl+C stops every suite and the test servers they started. New workspaces are still picked up without any change. CI runs the same `npm test`.
- **The studio page tests wait for events, not for time.** The fake API gets a hold: a test makes the API hold its answers, checks what the page shows while it waits, and then releases them. Release answers held requests one at a time in arrival order; a reset cancels held requests without applying them, so nothing leaks into the next test. This replaces the fixed `__delay` values (400 to 3000 ms) in `publish.test.ts`, `delete.test.ts` and the `editor-*.test.ts` files. The reload test in `editor-leave.test.ts` waits for the browser's leave prompt instead of a 2 s reload timeout.
- **The studio page tests run on two Playwright workers.** Each worker gets its own fake API and its own four studio servers, on its own ports, so no worker sees another's requests or changes its posts. Worker 0 keeps 4020 and 3200-3203. Worker 1 uses 4021 and 3204-3207. Each test file imports `test` from a small fixture module that points `baseURL` at its worker's servers; no assertion changes. A probe that runs first proves the two workers can't see each other's requests.

Expected result: a full local run of about 2.5 min (lint and typecheck 26 s, then the suites in parallel, with the studio's page tests at about 1.5 min).

## Out of scope

- Lint beside typecheck (step 1 of the backlog item). It would save about 8 s, but `npm run typecheck` rewrites `.next/types` (with `next typegen`) while lint's type-aware rules read those files, so the two would race (design.md §2).
- A shorter action timeout for the studio's test server (step 2 of the backlog item: an environment variable for `studio/src/api/posts.ts`). Held answers need the normal 8 s timeout, and the variable would add a production setting for one 9 s test (design.md §5).
- Parallel API test files (a database per worker), and more than one worker for the web page tests. Both go in `docs/backlog.md` with this change's numbers.
- Changing what any test asserts. A test changes only how it waits or which ports it uses. Each changed test gets a rebuilt mutation check.
- Splitting CI into several jobs. The required check name `checks` stays as it is.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ci`: new requirement: `npm test` runs every workspace's suite at the same time, shows each suite's output whole, and fails when any suite fails.

## Impact

- New: the test runner (`packages/workspace-tests/`, a private workspace with its own Vitest tests). The root `package.json` `test` script calls it.
- Studio: `studio/playwright.config.ts` (two workers, ports per worker, the probe project), `studio/e2e/test.ts` (the worker fixture), `studio/e2e/fake-api.ts` (hold, release, cancelling reset), new `studio/e2e/fake-api.test.ts` and `studio/e2e/isolation.test.ts`, the `test` import in all 41 test files, the tests that used `__delay`, `__list-delay` or the reload timeout, and `studio/README.md` (ports).
- `eslint.config.js`: studio test files must import `test` from `./test.ts`, not from `@playwright/test`.
- Ports during a studio test run: 4020-4021 and 3200-3207. The dev ports 3000-3002 and 5432 are untouched.
- No new dependency. No production code changes.
- `docs/backlog.md`: this item is removed, and the two out-of-scope follow-ups are added.
