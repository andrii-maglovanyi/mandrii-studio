# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module, route or build error; add a stub that renders or returns the wrong thing first) before the code changes. A test that passes before its code exists is proven able to fail by breaking the code it guards, noted in the commit. The tasks without a red test are listed in design.md "TDD exceptions". Commit after each task. Use Node 26 (`.nvmrc`: `export PATH=$HOME/.nvm/versions/node/v26.15.0/bin:$PATH`).

Studio page tests are Playwright tests in `studio/e2e/`, run with `npm test -w studio` (Vitest, production build, page tests). While working, `npx -w studio playwright test <file>` reruns one file after `npm run build -w studio`.

## 1. The shared client

- [x] 1.1 Move the generated client to `packages/api-client` (design.md §1; TDD exception).
  - `git mv` `web/src/api/gen/` to `packages/api-client/src/gen/`, `web/openapi-ts.config.ts` to the package (input `../../api/openapi.yaml`, output `./src/gen`, `tsConfigPath` the package's), and `web/src/api/gen.test.ts` to `packages/api-client/src/gen.test.ts` (its message names `packages/api-client/src/gen` and `npm run api-client -w @mandrii/api-client`).
  - Add the package's `package.json` (`name`, `version` 0.0.0, `private`, `type: module`, `engines` Node >=26, `exports`, scripts, as `web/`'s), `tsconfig.json` (bundler resolution, DOM lib; `include` covers `src`, `openapi-ts.config.ts` and `vitest.config.ts`, so type-aware lint finds every file), `vitest.config.ts` and `README.md`; move `@hey-api/openapi-ts` 0.99.0 from `web/` to it; add `packages/*` to the root `workspaces`; `web/` depends on `@mandrii/api-client` and imports it in `src/api/posts.ts`, `src/api/posts.test.ts` and `e2e/fixtures.ts`; drop `web/`'s `api-client` script.
  - Update the lint ignore, the `.github/dependabot.yml` comment and `web/README.md` ("The API client").
  - Verify:
    - edit one generated file: the drift test goes red with the new command in its message; revert
    - `npm test -w @mandrii/api-client` and `npm test -w web` pass (the 43 unit tests and the 41 page tests)
    - `npm run lint` and `npm run typecheck` pass; `npm ls @hey-api/openapi-ts` shows it only under the package; `npm audit` reports nothing moderate or higher
    - `git grep -n "api/gen" -- ':!openspec/changes/archive'` finds no stale path

## 2. The studio workspace

- [x] 2.1 Create `studio/` with a bare app (design.md §2; TDD exception).
  - `package.json` named `@mandrii/studio`, with the versions `web/` pins, `@mandrii/api-client`, and scripts `dev` (`next dev`, no host or port yet, so 2.4 can go red), `build`, `start` (`next start`) and `typecheck` (`next typegen && tsc -p .`). No `test` script yet: Vitest exits 1 with no test files, and the root `npm test` skips a workspace without one. `tsconfig.json` as `web/`'s; `next.config.ts` with only `agentRules: false` and `experimental.agentUpgrade: false` (headers come in 2.5); a bare `src/app/layout.tsx` and empty `page.tsx`; `studio` in the root `workspaces`; `studio/next-env.d.ts` in `.gitignore`.
  - `studio/README.md`: what it is, that it stays local until login, how to run it (`API_URL=http://127.0.0.1:3000 npm run dev -w studio`, then open `http://127.0.0.1:3002`, not `localhost`, which can resolve to `::1`), the commands table.
  - Verify: `npm ci` passes, `git diff package-lock.json` adds no package that isn't already in the lockfile, `npm run typecheck`, `npm run build -w studio` and `npm test` pass from the root, and `next dev` writes no `studio/AGENTS.md`.

- [x] 2.2 Lint `studio/` (design.md §9; TDD exception). Add a temporary `studio/src/lint-probe.tsx` with an unawaited promise, `void count`, an `<img>` and an image without `alt`. `npm run lint` already reports the first two (the root type-aware and SonarJS rules cover every TS file) but not `@next/next/no-img-element` or `jsx-a11y/alt-text`. Then extend the Next block to `studio/**` with both root dirs and add the ignores. Verify: `npm run lint` reports all four on the probe as errors and no "Pages directory cannot be found"; delete the probe; `npm run lint` passes.

- [x] 2.3 Playwright harness (design.md §8; TDD exception). Add `@playwright/test` 1.66.1, `playwright.config.ts` (the four processes started with `npm run start` and `PORT`, `wait.stdout`, one worker, no reuse), `e2e/fake-api.ts` (strict query checks, canned pages keyed by query, `/empty`, `GET /__requests`) with typed `e2e/fixtures.ts`, Playwright's output in `.gitignore` and the lint ignores, and the `test` script `next build && playwright test`. One smoke test: each server answers `/` and the fake API answers `/__requests`, and the fake API answers 400 to `limit=5` and to `status=draft&status=draft`. Verify: `npm test -w studio` passes; changing a fixture's `status` to `'archived'` fails `npm run typecheck`; revert.

- [x] 2.4 Listen only on this machine (spec "The studio listens only on this machine"). Start with failing tests:
  - Vitest `studio/src/scripts.test.ts`: `dev` and `start` both contain `-H 127.0.0.1` and `-p ${PORT:-3002}`. This is the first Vitest test: add `vitest.config.ts` and make the `test` script `vitest run && next build && playwright test`.
  - page test `e2e/binding.test.ts`: the 3200 server answers 200 on `127.0.0.1`, and a connection on `::1` and on every non-internal IPv4 address fails with exactly `ECONNREFUSED` (design.md §8; no skip)

  Both are red with the 2.1 scripts. Then set the scripts. Verify: the tests pass; `npm run dev -w studio` prints `http://127.0.0.1:3002`.

- [x] 2.5 Response headers (spec "Response headers"). Start with a failing page test: `/` and an unknown address both have `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY` and no `X-Powered-By`. Then set them in `next.config.ts`. Verify: the test passes.

- [x] 2.6 Only local host names (spec "Only local host names are served", design.md §2). Start with a failing page test: `request.get('/')` with `Host: evil.example:3200` gets 421 with the response headers of 2.5 and the fake API records no request; with `Host: localhost:3200` and `Host: 127.0.0.1:3200` it gets 200. Then add `src/proxy.ts`. Verify: the test passes, and so do lint and typecheck.

## 3. Data and helpers

- [x] 3.1 Read the address and build links (design.md §4). Start with failing Vitest tests in `studio/src/list/query.test.ts`:
  - `readListQuery`: no parameters → defaults; each enum value of `status`, `sort` and `order`, read from objects declared `satisfies Record<Union, true>` with the generated unions (design.md §4; prove it: remove one key and see `typecheck` fail, then restore); `tag=go`, `tag=machine-learning`; a cursor with `+`, `/` and `=` kept as it is (opaque); an unknown parameter ignored; a single empty value as not given; invalid for a repeated parameter (also `status=&status=draft`), an unknown enum value, `tag=Go`, `tag=-go`, `tag=a--b`, a 101-character tag and a 401-character cursor
  - `listHref`: defaults → `/`; non-defaults in the fixed order; a cursor with `+`, `/` and `=` URL-encoded

  Stubs first (`readListQuery` always returns the defaults, `listHref` returns `/`). Verify: the tests pass, and so do lint and typecheck.

- [x] 3.2 London date and time (spec "Dates show London date and time"). Start with failing Vitest tests: `2026-12-27T23:30:00.000Z` → `27 Dec 2026, 23:30`; `2026-06-30T23:30:00.000Z` → `1 Jul 2026, 00:30`; the label for each sort ("Updated", "Created", "First published") and `Not published` for a null `publishedAt`, with `TZ=America/Los_Angeles`. Stub returns `''` first. Verify: the tests pass.

- [x] 3.3 The API call (design.md §3). Start with failing Vitest tests in `studio/src/api/posts.test.ts`, with a recording fake `fetch`:
  - 200 → the page; 400 with a cursor → rejected cursor
  - 400 without a cursor, 500, a network error, a 200 that isn't JSON and a missing `API_URL` each throw, with no problem `detail` in the message
  - the request has only the non-default parameters, never `limit`, and `cache: 'no-store'`; a trailing `/` in the base URL gives no `//`
  - a fake `fetch` that never answers, with a 50 ms timeout, throws

  Stubs first. Verify: the tests pass, and so do lint and typecheck.

## 4. The list page

Read `.agents/skills/impeccable/reference/craft-floor.md` before the first UI edit in this group.

- [x] 4.1 Show the posts (spec "The post list shows every post"). Start with failing page tests, JavaScript off: "Drafts and published posts" (order, `/posts/{id}` links, "Draft" and "Published", tag names, `Updated` dates with `<time dateTime>`), one `h1`, `lang="en"`, the title `Posts · Mandrii Studio`. Then add the layout, the list and its CSS Module (design.md §5). Verify: the tests pass.

- [x] 4.2 Status filter and sort (spec "Status filter and sort"). Start with failing page tests, JavaScript off: "Drafts, oldest created first" sent from a page opened with a cursor (the API's recorded query has no cursor; the form's selected options; `Created` dates), "Keeps the tag", "Defaults" (no query parameters sent) and "Unknown query parameter". Then add the form. Verify: the tests pass.

- [ ] 4.3 Tag filter (spec "Tag filter"). Start with failing page tests: "Follow a tag", "Remove the tag" and "Tag no post carries", with the API's recorded queries. Then add the tag links and the active-tag line. Verify: the tests pass.

- [ ] 4.4 Paging (spec "The list pages forward"). Start with failing page tests: "Next page with filters" (the recorded cursor and filters, the "First page" link) and "Last page"; following the link whose cursor has `+`, `/` and `=` sends the API exactly that cursor. Prove the encoding matters: build the href without encoding, see it go red, restore. Verify: the tests pass.

- [ ] 4.5 Messages (specs "Links with bad values", "Page links the API rejects", "Empty lists"). Start with failing page tests, JavaScript off: "Unknown status" and "Repeated parameter" (the message, the link to `/`, no recorded request), "Empty value", "Repeated with an empty value", "Cursor from another query" (`cursor=stale`), "No posts" (the 3201 server), "No match" and "Empty later page". Verify: the tests pass.

- [ ] 4.6 404 and error pages, freshness (specs "404 and error pages", "The list is always current"). Start with failing page tests: following a title link gives 404 and the 404 page's text and link (JavaScript on); `tag=boom` and the 3202 server give 500 and the error page; the raw 500 response holds neither the secret `detail` nor a stack and has the response headers of 2.5; two loads of a query no other test sends record two requests. Add `not-found.tsx` and `error.tsx`. Verify: the tests pass. The freshness test is a characterization test (design.md §8): prove it can fail by wrapping the call in `unstable_cache` and seeing one recorded request, then revert. If the raw-response check passes before `error.tsx` exists (as in `web/`), note it as a characterization test in the commit too.

- [ ] 4.7 Phone and laptop widths (spec "The list works without JavaScript and on phones"). Start with the failing page test at 375 × 812 with the fixture whose title has a 60-character word and 5 tags (no sideways scroll; each post's title, status, date and tags visible) and the "No JavaScript" walk (form, tag, "Next page"). Fix the CSS until they pass. Then take screenshots at 375 and 1280 wide, light and dark, check them against design.md §5 (focus visible, 44 px targets on narrow screens, long titles wrap) and fix what's off. Verify: the tests pass; the screenshots are shown in the task report.

## 5. Docs and integration

- [ ] 5.1 Docs. Root `README.md` lists `studio/` and `packages/api-client`; `studio/README.md` describes the tests and the behaviour worth knowing (fresh reads, no caching, local only, `/posts/{id}` is a 404 until the editor); `docs/backlog.md` gains `GET /studio/tags` for a tag dropdown that includes draft-only tags, and a `Host` check for the API in development (DNS rebinding can reach its unauthenticated write routes on 127.0.0.1 today; design.md §2). Verify: every command in `studio/README.md` and `packages/api-client/README.md` runs as written.

- [ ] 5.2 End to end and the detector.
  - Against the local API and dev database:
    - First record every post's `id`, `slug`, `status` and `updatedAt` (`GET /studio/posts?limit=100`, following `nextCursor`) and every tag row (`SELECT id, slug, name FROM tags ORDER BY slug`).
    - Start the API and `npm run dev -w studio`. Create 3 temporary posts through the API with unique slugs (`walk-check-<unix time>-1` to `-3`): two drafts with a tag named `walk-check-<unix time>`, and one published. Note their ids.
    - Walk the list in the studio with each filter, sort and order (paging needs more than 20 posts, so the page tests cover it).
    - Delete only those 3 posts through the API (`DELETE /studio/posts/{id}`).
    - The API has no route that deletes a tag and keeps tags no post uses, so remove the one test tag as an operator-only cleanup, not studio behaviour: `printf '%s
' "DELETE FROM tags WHERE slug = :'slug' AND NOT EXISTS (SELECT 1 FROM post_tags WHERE tag_id = tags.id);" | docker compose exec -T postgres psql -U mandrii -d mandrii -v slug=walk-check-<unix time>` (a psql variable, not text pasted into the SQL), expecting `DELETE 1`.
    - Verify the posts and tags recorded first are all still there, unchanged, and nothing else is left.
  - Run `.agents/skills/impeccable/scripts/impeccable detect --json --changed`; fix or answer each finding. Keep its summary in this task's commit message for the PR description later.
  - Run `npm run lint`, `npm run typecheck`, `npm test` and `npm audit` from the root.
  - Verify: all pass, and the commit message holds the detector summary.

## Workflow follow-up

- `requesting-code-review` on the branch's commits.
- `openspec-archive-change` so the `studio-site` and `ci` specs merge with the code.
- `finishing-a-development-branch`: open the PR with the detector summary from task 5.2 in its description, and record the first CI run's duration on the PR.
