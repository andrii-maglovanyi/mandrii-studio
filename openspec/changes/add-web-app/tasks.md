# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module or route; add a stub that renders or returns the wrong thing first) before the code changes. A test that passes before its code exists is proven able to fail by breaking the code it guards, noted in the commit. Commit after each task. Use Node 26 (`.nvmrc`). The API tests need Docker (the `postgres` service in `compose.yaml`); the web tests don't.

Page tests are Playwright tests in `web/e2e/`. Run them while working with `E2E_DEV=1 npx playwright test -w web` (dev server) and before each commit with `npm test -w web` (production build).

## 1. Workspace and tooling

- [ ] 1.1 Create the `web/` workspace with no pages yet. No behaviour, so no test.
  - Add `next` 16.5.3, `react` and `react-dom` 19.3.1, `@types/react`, `@types/react-dom`, and `eslint-config-next` 16.5.3 (root dev dependency).
  - Add `web/package.json` (engines Node 26, scripts `dev`, `build`, `start`, `typecheck`, `test`), `tsconfig.json`, `next.config.ts` (design.md §1), and `web` to the root `workspaces`.
  - Settle the `typecheck` command (design.md §1) and write it in `web/README.md`.
  - Verify:
    - `npm ci` passes with `engine-strict`, and `git diff package-lock.json` shows no package with an install script
    - the "overriding peer dependency" warnings are the three expected ones
    - `npm audit` reports nothing moderate or higher
    - `npm run typecheck` and `npm test` pass from the root

- [ ] 1.2 Lint `web/` from the root config (design.md §8). Start with a temporary `web/src/lint-probe.tsx` holding an unawaited promise, a `void` expression, an `<img>` and an image without `alt`. Run `npm run lint` and see it report nothing for the Next and accessibility rules. Then add the config. Verify:
  - `npm run lint` reports `@typescript-eslint/no-floating-promises`, `sonarjs/void-use`, `@next/next/no-img-element` and `jsx-a11y/alt-text` on the probe, and no "Pages directory cannot be found"
  - delete the probe; `npm run lint` passes

- [ ] 1.3 API: pin that a body is stored unchanged (posts spec "A post body is Markdown source"). Add a test in `api/src/posts/posts.test.ts`: a body `# Title\n\n**bold** <b>raw</b>` with leading and trailing blank lines comes back byte for byte from `GET /studio/posts/{id}`. It passes before any change, so prove it can fail: make the store trim the body, see it go red, then revert. Verify: `npm test -w api` passes.

## 2. Contract client

- [ ] 2.1 Generate the client (design.md §2). Add `@hey-api/openapi-ts` exactly `0.99.0` (dev), `openapi-ts.config.ts`, and the `api-client` script.
  - Start with the drift test in `web/src/api/gen.test.ts`: generate into a temporary directory and compare every file with `src/api/gen/`, failing with `npm run api-client -w web`. It goes red because `src/api/gen/` doesn't exist yet. Then generate and commit.
  - Add a `web/vitest.config.ts` and `vitest run` to the `test` script.
  - Prove the drift test can fail: edit one generated file, see it go red with the command in its message, then revert.
  - Verify: `npm test -w web` and `npm run typecheck` pass, and generated code is excluded from lint.

- [ ] 2.2 Wrap the two calls (design.md §3). Start with failing Vitest tests in `web/src/api/posts.test.ts`, using a recording fake `fetch` passed to the generated client:
  - 200 from `GET /posts` returns the page
  - 400 with a cursor returns not found
  - 500, a network error and a missing `API_URL` each throw, and the thrown message holds no problem `detail`
  - 200 and 404 from `GET /posts/{slug}`
  - the `fetch` call received `next: { revalidate: 60, tags: ['posts'] }`, and `['post:hello-world']` for one post

  First write `posts.ts` as stubs that return the wrong result. Verify: the tests pass, and so do typecheck and lint.

## 3. The home page

- [ ] 3.1 Playwright, the fake API and the layout (design.md §7). Add `@playwright/test`, `playwright.config.ts` with the five servers, `e2e/fake-api.ts` and its fixtures (`satisfies` the generated types), and `.gitignore` entries for Playwright's output.
  - Start with a failing page test: `/` has `lang="en"`, the title `Mandrii` and one `h1`. First add a `page.tsx` that renders nothing, then add `layout.tsx` with the site name and the title template.
  - Verify: `npm test -w web` builds once and passes. Breaking a fixture's type (a number for `title`) fails `npm run typecheck`; revert.

- [ ] 3.2 List the posts. Start with failing page tests from the public-site spec:
  - "Two published posts": order, links to `/posts/{slug}`, `27 December 2026`-style dates in `<time dateTime>`, tag names
  - "No posts", on the server backed by the empty fake API

  Then render the list. Verify: the tests pass, and so do lint and typecheck.

- [ ] 3.3 Page through older posts. Start with failing page tests:
  - "Next page": follow "Older posts" from `/`, land on `/?cursor=...`, see the second page
  - "Last page": no link
  - "Rejected cursor": `/?cursor=not-a-cursor` responds 404 with the 404 page

  Add `not-found.tsx`. Verify: the tests pass.

## 4. The post page

- [ ] 4.1 Show a post. Start with failing page tests:
  - "Published post": status 200, the title as the only `h1`, the date, tags and a link back to `/`
  - "Unknown or unpublished post": the fake API's 404 slug responds 404 with the 404 page
  - the body text is in the HTML fetched without JavaScript (`request.get`, not the browser): "Server-rendered HTML"

  Render the body as plain text for now. Verify: the tests pass.

- [ ] 4.2 Render the body as Markdown (design.md §5). Add `react-markdown` and `remark-gfm`. Start with failing page tests from "Post bodies render as Markdown without raw HTML":
  - formatting: bold, `h2`, a list, a GFM table
  - raw HTML: no `script` or `b` element from the body, and no dialog or console error from it
  - a `javascript:` link has no such URL
  - `# Section` becomes an `h2`, and the page keeps one `h1`

  Then add `post-body.tsx`. Prove `skipHtml` matters: remove it, see the raw-HTML test go red, then restore. Verify: the tests pass.

- [ ] 4.3 Titles and preview tags. Start with failing page tests from "Pages carry their own title and preview tags", read from the HTML without JavaScript:
  - a post page's `<title>`, `og:title`, `og:type` `article` and `article:published_time`
  - the home page's title
  - a 404 post page's title isn't a post's title

  Then add `generateMetadata`. Check with the fake API's request counts that one post page load calls `GET /posts/{slug}` once, though both the page and `generateMetadata` ask for it. Verify: the tests pass.

## 5. Failures and freshness

- [ ] 5.1 Error page. Start with failing page tests from "API failures show an error page":
  - the 500 cursor and the `{}` cursor each respond 500 with the error page, and no partial list
  - the server backed by the unreachable API responds 500 with the error page
  - none of them shows a stack trace or the API's `detail`

  Then add `error.tsx`. Verify: the tests pass, and there is no `loading.tsx` anywhere in `web/src/app` (design.md §4).

- [ ] 5.2 Data cache. Start with a failing page test from "Within the cache window": load `/` twice, then read `GET /__requests` from the fake API and expect at most one `GET /posts` call for those loads. First make the call pass `cache: 'no-store'` so the test goes red, then restore the `next.revalidate` options from 2.2. Verify: the test passes.

## 6. CI, deploy readiness and docs

- [ ] 6.1 CI installs Chromium (ci spec "CI provides a browser for page tests"). Add `npx playwright install --with-deps chromium` after `npm ci` in `.github/workflows/ci.yml`. This is workflow config, so there's no local test; the PR's CI run checks it. Verify: the steps run in the order install, browser, lint, typecheck, database, test, and the PR's `checks` job runs the page tests (they appear in its log).

- [ ] 6.2 Standalone build smoke check. Start with a failing test in `web/e2e/standalone.test.ts` (a Playwright test without a browser): after `next build`, `.next/standalone/web/server.js` exists and, started with `API_URL` pointing at the fake API, serves `/` with status 200. It fails until `outputFileTracingRoot` points at the repo root: set it to `web/` first. Verify: the test passes.

- [ ] 6.3 Docs.
  - `web/README.md`: run against a local API (`API_URL`), test (`npm test -w web`, `E2E_DEV=1`), regenerate the client, the typecheck command, and what the standalone output needs when deployed (copy `public/` and `.next/static`; a writable `.next/cache`).
  - Root `README.md`: the new workspace.
  - `docs/backlog.md`: instant revalidation on publish (`revalidateTag` from a route the API calls); tag pages; an excerpt field; `og:url` and canonical URLs once the site's address is configured; Cache Components.
  - Verify: the commands in `web/README.md` run as written.

## 7. Integration check

- [ ] 7.1 Run everything once more on the finished branch: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` (API and web), `npm audit` and `openspec validate --all --strict`. Record how long `npm test -w web` takes, to compare with CI's 10-minute limit. Run `npm run api-client -w web` and check that `git status` stays clean. Open `/` and a post with `npm run dev -w web` against the local API and look at them once.

## Workflow follow-up

- Request code review (`requesting-code-review`), then archive the change (`openspec-archive-change`), change ADR-004's status to Accepted, then finish the branch and open the PR (`finishing-a-development-branch`).
