# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module, route or build error; add a stub that renders or returns the wrong thing first) before the code changes. A test that passes before its code exists is proven able to fail by breaking the code it guards, noted in the commit. The tasks without a red test are listed in design.md "TDD exceptions". Commit after each task. Use Node 26 (`.nvmrc`). The API tests need Docker (the `postgres` service in `compose.yaml`); the web tests don't.

Page tests are Playwright tests in `web/e2e/`, run with `npm test -w web` (Vitest, production build, page tests). While working, `npx -w web playwright test <file>` reruns one file after `npm run build -w web`.

## 1. Workspace and tooling

- [x] 1.1 Create the `web/` workspace with a bare app (TDD exception).
  - Add `next` 16.5.3, `react` and `react-dom` 19.3.1, `@types/react`, `@types/react-dom`, and `eslint-config-next` 16.5.3 (root dev dependency).
  - Add `web/package.json` (engines Node 26; scripts `dev`, `build`, `start`, `typecheck`; no `test` script until 2.1), `tsconfig.json` (design.md §1, with `include` covering `src/`, `e2e/` and the config files), a minimal `next.config.ts` that sets nothing (`htmlLimitedBots` comes in 4.3, `poweredByHeader` and `headers()` in 5.3, so their tests can go red), `web` to the root `workspaces`, and `web/next-env.d.ts` to `.gitignore`.
  - Add a bare `src/app/layout.tsx` (`<html><body>{children}</body></html>`, no `lang`, no title) and an empty `src/app/page.tsx`, so `next typegen` and `next build` have an app directory. Props are typed `Readonly<...>`.
  - Settle the `typecheck` command (`next typegen`, then `tsc --noEmit`; design.md §1) and write it in `web/README.md`.
  - Verify:
    - `npm ci` passes with `engine-strict`, and `git diff package-lock.json` shows no new package with an install script
    - the "overriding peer dependency" warnings are the three expected ones
    - `npm audit` reports nothing moderate or higher
    - `npm run typecheck`, `npm run build -w web` and `npm test` pass from the root

- [x] 1.2 Lint `web/` from the root config (design.md §8). Start with a temporary `web/src/lint-probe.tsx` holding an unawaited promise, a `void` on a non-promise value (`void count`), an `<img>` and an image without `alt`. Run `npm run lint` and see it report nothing for the Next and accessibility rules. Then add the config. Verify:
  - `npm run lint` reports `@typescript-eslint/no-floating-promises`, `sonarjs/void-use`, `@next/next/no-img-element` and `jsx-a11y/alt-text` on the probe, all four as errors (exit code 1), and no "Pages directory cannot be found"
  - delete the probe; `npm run lint` passes

- [x] 1.3 API: pin that a body is stored unchanged (posts spec "A post body is Markdown source"). Add a test in `api/src/posts/posts.test.ts`: a body `# Title\n\n**bold** <b>raw</b>` with leading and trailing blank lines comes back byte for byte from `GET /studio/posts/{id}`, and from `GET /posts/{slug}` after publishing. It passes before any change, so prove it can fail: make the store trim the body, see it go red, then revert. Verify: `npm test -w api` passes.

## 2. Contract client

- [x] 2.1 Generate the client (design.md §2).
  - Add `@hey-api/openapi-ts` exactly `0.99.0` (dev), with `output.module.extension: null` and `output.tsConfigPath` set to `web/tsconfig.json` in `openapi-ts.config.ts` (design.md §2), the root `overrides` for `@hey-api/shared` (`cross-spawn` 7.1.2, `semver` 7.8.6) and `@hey-api/json-schema-ref-parser` (`js-yaml` 4.3.3) with a comment on when to remove them, `vitest` ^5.1.2 and `@types/node` ^26.6.12 to `web/` dev dependencies, `openapi-ts.config.ts`, `vitest.config.ts` (`include: ['src/**/*.test.ts']`), and the scripts `api-client` and `test` (`vitest run`).
  - Right after installing: `npm audit` reports nothing moderate or higher, and `npm ls cross-spawn semver js-yaml` shows the overridden versions under the `@hey-api` packages and no `invalid`.
  - Start with the drift test in `web/src/api/gen.test.ts`: generate into a temporary directory and compare the file set and contents with `src/api/gen/`, treating a missing directory as empty, failing with `npm run api-client -w web`. It goes red on the comparison because `src/api/gen/` doesn't exist yet. Then generate and commit.
  - Prove the drift test can fail: edit one generated file, see it go red with the command in its message, then revert.
  - Import style test in the same file: no generated file has a relative import ending in `.js`. Run it red first by generating once without `output.module.extension: null` (the output then imports `./client.gen.js`), then add the option and regenerate.
  - Check that the generated client builds: temporarily import it from `page.tsx`, run `npm run build -w web`, then remove the import.
  - Verify: `npm test -w web` and `npm run typecheck` pass, and generated code is excluded from lint.

- [x] 2.2 Wrap the two calls (design.md §3). Start with failing Vitest tests in `web/src/api/posts.test.ts`, passing a recording fake `fetch` and a base URL through the factory in `posts.ts`:
  - 200 from `GET /posts` returns the page
  - 400 with a cursor returns not found
  - 500, 400 without a cursor, a network error (the client returns `response: undefined`), a 200 whose body isn't JSON, and a missing `API_URL` each throw, and the thrown message holds no problem `detail`
  - 200, 404 and 414 from `GET /posts/{slug}` (404 and 414 return not found)
  - the `fetch` call received `next: { revalidate: 60, tags: ['posts'] }`, and `['post:hello-world']` for one post

  First write `posts.ts` as stubs that return the wrong result. Verify: the tests pass, and so do typecheck and lint.

- [x] 2.3 Pure helpers (design.md §3, §6). Start with failing Vitest tests:
  - `readCursor`: absent → first page; `'abc'` → `'abc'`; `''` → invalid; `['a', 'b']` → invalid
  - `formatDate`: `2026-12-27T23:30:00.000Z` → `27 December 2026`; `2026-06-30T23:30:00.000Z` → `1 July 2026`, with the test process's `TZ` set to `America/Los_Angeles`

  Stubs first (`readCursor` returns first page, `formatDate` returns `''`). Verify: the tests pass.

## 3. The home page

- [x] 3.1 Playwright harness (design.md §7; TDD exception). Add `@playwright/test` exactly 1.66.1, `playwright.config.ts` (`testDir: 'e2e'`, the four servers with `wait.stdout`, one worker, no reuse), `e2e/fake-api.ts` with its fixtures (`satisfies` the generated types) and `GET /__requests`, `e2e/clear-fetch-cache.ts` run by each `next start` command, and Playwright's output in `.gitignore` and the lint ignores. Extend the `test` script to `vitest run`, `next build` and `playwright test`.
  - First check that `API_URL=http://127.0.0.1:4010/empty` reaches the fake API's `/empty/posts`; if the client drops the path, use a second fake API port instead (design.md §7).
  - One smoke test: each of the three `next start` servers answers `/` (any status) and the fake API answers `/__requests`.
  - Verify: `npm test -w web` builds once and passes. Breaking a fixture's type (a number for `title`) fails `npm run typecheck`; revert.

- [x] 3.2 The layout. Start with a failing page test: `/` has `lang="en"`, the title `Mandrii` and one `h1`, which the bare layout from 1.1 doesn't have. Then add the site name, the title template and the home page's `h1`. Verify: the test passes.

- [x] 3.3 List the posts. Start with failing page tests from the public-site spec, in a JavaScript-disabled context:
  - "Two published posts": order, links to `/posts/{slug}`, the London dates in `<time dateTime>`, tag names
  - "No posts", on the server backed by `/empty`
  - "Unknown query parameter": `/?utm_source=telegram` shows the first page, and `GET /__requests` shows `GET /posts` without `utm_source`

  Then render the list. Verify: the tests pass, and so do lint and typecheck.

- [x] 3.4 Page through older posts. Start with failing page tests:
  - "Next page": follow "Older posts" from `/`, land on `/?cursor=...`, see the second page
  - "Cursor with reserved characters": follow the link whose cursor has `+`, `/` and `=`; the fake API received exactly that cursor. Prove the encoding matters: build the href without `encodeURIComponent`, see it go red, restore.
  - "Last page": no link. It passes once the link exists; prove it by rendering the link unconditionally and seeing it go red.
  - "Rejected cursor": `/?cursor=not-a-cursor` responds 404, and the 404 page's text shows (JavaScript on)
  - "Empty or repeated cursor": `/?cursor=` and `/?cursor=a&cursor=b` respond 404, and the fake API recorded no request for them

  Add `not-found.tsx`. Verify: the tests pass.

## 4. The post page

- [x] 4.1 Show a post. Start with failing page tests:
  - "Published post": status 200, the title as the only `h1`, the date, tags and a link back to `/`
  - "Server-rendered HTML": in a JavaScript-disabled context, the `h1`, date, tags and body text are visible
  - "Unknown or unpublished post": the fake API's 404 slug responds 404 with the 404 page
  - "Slug too long": a 101-character slug responds 404 with the 404 page

  Render the body as plain text for now. Verify: the tests pass.

- [x] 4.2 Render the body as Markdown (design.md §5). Add `react-markdown` and `remark-gfm`. Start with failing page tests from "Post bodies render as Markdown" and "Post bodies render no raw HTML, unsafe links or images", in a JavaScript-disabled context:
  - "Markdown formatting": bold, the `##` heading as `h3`, a list, a GFM table
  - "Raw HTML": the fixture puts `<script>alert(1)</script>` and `hi <b>bold</b> end` in separate paragraphs (on one line they form a single HTML block and the text is dropped too). The visible text contains `hi bold end` and none of `<script>`, `alert(1)`, `<b>`; no `script` or `b` element inside the post's `article`
  - "Script link": "click" is plain text; no link in the body has a `javascript:` or empty `href`
  - "Image": no `img` in the body, "A diagram" visible, and the fake API recorded no request for `/diagram.png`
  - "Heading levels": `# One`, `##### Five`, `###### Six` render as `h2`, `h6`, `h6`; one `h1`

  Then add `post-body.tsx`. Prove each safety rule matters, one at a time, and restore after each: remove `skipHtml` (raw-HTML test goes red), pass `urlTransform={(url) => url}` (script-link test goes red), remove `components.a` (script-link test goes red on the empty `href`), remove `components.img` (image test goes red). Verify: the tests pass.

- [x] 4.3 Titles and preview tags. Start with failing tests from "Pages carry their own title and preview tags", using `request.get` with a crawler user agent that isn't on Next's bot list (`ExampleCrawler/1.0`) and reading the response's `<head>`:
  - "Post page tags" on a slug no other test requests (a cache miss): `<title>` `Hello world · Mandrii`, `og:title` `Hello world`, `og:type` `article`, `article:published_time`, all inside `<head>`
  - the home page's title `Mandrii`
  - "Unknown post title": a 404 post page's title isn't a post's title

  Then add `generateMetadata`; the post test stays red (tags in `<body>`) until `htmlLimitedBots: /.*/` is set in `next.config.ts` (design.md §6). The home and 404 title tests pass already from 3.2; prove them by changing the title template's default and seeing both go red, then revert. Verify: the tests pass.

## 5. Failures, freshness and headers

- [x] 5.1 Error page. Start with failing page tests from "API failures show an error page":
  - the 500 cursor responds 500, and the error page's text shows after hydration, with no list
  - the server backed by the unreachable API responds 500 with the error page
  - for both, after hydration, the visible error page contains neither the wrapper's error message nor the API's `detail`. The fake API's 500 carries a distinctive `detail` (`fake-api-secret-detail`). Prove the check can fail by rendering `error.message` in `error.tsx` and seeing it go red, then revert.
  - for both, the raw response (`request.get`) contains no `detail`, error message or stack. This is a characterization test of Next's production error boundary (the server body is empty, design.md Context), so it passes before `error.tsx` exists and has no red step; it is listed in design.md "TDD exceptions". That the wrapper's thrown message excludes `detail` is proven by 2.2's unit tests.
  - "Status without JavaScript" (requirement "Error statuses come in the first response"): `request.get` of the 404 slug's post page and of the 500 cursor returns 404 and 500

  Then add `error.tsx`. Verify: the tests pass, and there is no `loading.tsx` anywhere in `web/src/app` (design.md §4).

- [x] 5.2 Data cache. Start with failing page tests from "Within the cache window", each on its own probe that nothing else requests or links to:
  - load `/?cursor=cache-probe` twice; `GET /__requests` shows exactly one `GET /posts?cursor=cache-probe` after the first load and still one after the second
  - load `/posts/cache-probe` twice; exactly one `GET /posts/cache-probe` after the first load (the page and `generateMetadata` share it) and still one after the second

  Make them go red first: make `posts.ts` pass `cache: 'no-store'` (second count becomes two), then restore the `next.revalidate` options from 2.2. Prove the sharing between the page and `generateMetadata` matters: make only `generateMetadata`'s call use `cache: 'no-store'`, so the same URL is fetched twice, see the first count become two, revert. Verify: the tests pass.

- [x] 5.3 Security headers. Start with failing tests (`request.get`) from "Responses carry basic security headers": `/`, a 404 post page and the 500 cursor page have `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` and no `X-Powered-By`. Then set them in `next.config.ts` (design.md §6). Verify: the tests pass.

## 6. CI and docs

- [x] 6.1 CI and Dependabot (ci spec "CI provides a browser for page tests"; TDD exception). Add `npx playwright install --with-deps chromium` after `npm ci` in `.github/workflows/ci.yml`, and `NEXT_TELEMETRY_DISABLED: 1` to the `checks` job's `env`. In `.github/dependabot.yml`, add `exclude-patterns: ["@hey-api/openapi-ts"]` to the `npm-minor-patch` group. Verify: the steps run in the order install, browser, lint, typecheck, database, test; the PR's `checks` job runs the page tests (they appear in its log); the `dependency-review` check passes.

- [x] 6.2 Docs.
  - `web/README.md`: run against a local API (`API_URL`), test (`npx playwright install chromium` once, `npm test -w web`, `npx -w web playwright test <file>`), regenerate the client, the typecheck command, turning off Next telemetry locally, and that the 404 and error pages' text needs JavaScript.
  - Root `README.md`: the new workspace.
  - `docs/backlog.md`: instant revalidation on publish (`revalidateTag` from a route the API calls); tag pages; an excerpt field; `og:url` and canonical URLs once the site's address is configured; Cache Components; a Content-Security-Policy with nonces; why 404 and error pages have an empty server-rendered body; Next's 500 for a malformed percent-escape in the path; images in posts; removing the `@hey-api` overrides when a release fixes them. Replace the stale OpenAPI tooling item (openapi-typescript for `web/`) with the contract linter part only.
  - Verify: the commands in `web/README.md` run as written.

## 7. Integration check

- [x] 7.1 Run everything once more on the finished branch: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (API and web), `npm audit` and `openspec validate --all --strict`. Record how long `npm test -w web` takes, to compare with CI's 10-minute limit. Run `npm run api-client -w web` and `npm test -w web`, and check that `git status` stays clean (no rewritten `tsconfig.json`, no `next-env.d.ts`). Open `/` and a post with `npm run dev -w web` against the local API and look at them once.

## 8. Fixes from the PR review (PR #27)

- [x] 8.1 Cache the wrapper's result with `unstable_cache` instead of the fetch response, so an unpublished post stops showing after the window (design.md §3). Page test first: cached 200, then the API answers 404, an edited post, or 500; after 60 s the first two follow the API and the third keeps the old post.
- [x] 8.2 An 8-second timeout on each API call; a trailing `/` in `API_URL` dropped; cursors over 400 characters invalid; `getPublishedPost` tests for 400 and a 200 that isn't JSON.
- [x] 8.3 Markdown: safe links and GFM autolinks keep working, footnotes keep their ids, backlinks and accessible names, and the footnotes heading is visually hidden.
- [ ] 8.4 Tests: the tracking-parameter test counts its own API request; the smoke test asserts each server's status.

## Workflow follow-up

- Request code review (`requesting-code-review`), then archive the change (`openspec-archive-change`), change ADR-004's status to Accepted, then finish the branch and open the PR (`finishing-a-development-branch`).
