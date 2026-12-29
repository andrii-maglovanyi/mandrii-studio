# Tasks

Every task that changes behaviour is test first: the named test fails on an assertion (not a missing module, export or route-not-registered crash) before the code changes. Each task ends with a mutation check (break the new code, watch the test go red) and with `npm test`, `npm run lint` and `npm run typecheck` passing before its commit. A test that passes before its code exists is a guard: prove it can fail by breaking the code it guards, on its own, and say so in the commit.

Run everything under Node 26 (`engines` is `>=26`; this machine's default `node` is 25.3): `export PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH"` and check `node --version` first. Tests need Docker running (`docker compose up -d --wait`).

Every task that changes a route or schema also regenerates the contract and the client, because `npm test` checks both: `npm run openapi -w api`, `npm run openapi:validate -w api` and `npm run api-client -w @mandrii/api-client`.

## 1. Search

- [x] 1.1 Add `q` with one-word matching and its checks. Start with a failing test in a new `api/src/posts/studio-search.test.ts` (same setup as `posts.test.ts`): post A titled "Trip to the sea", post B with "sea" only in its body, post C with neither; `GET /studio/posts?q=sea` lists A and B, last updated first ("Word in the title or the body"). Then add tests:
  - a body with "містом" is found by `q=міст` ("Part of a word")
  - an untitled post with "sea" in its body is found ("Untitled post")
  - `q=rust` with no match: 200, `items: []`, `nextCursor: null`
  - 100 "ї": 200; `q=`, `q=%20%20`, 101 characters, `q=a%00b` and `q=sea&q=trip`: 400 naming `q` with "must be 1 to 100 characters with a visible character and no NUL (U+0000) character"

  Contract, red first in `api/src/openapi/contract.test.ts`: "keeps path and query parameters expanded" lists `q` on `GET /studio/posts`, and "names the default of each studio list parameter" covers its description. Add `q` to `StudioPostQuery` (`maxLength: 100`, `visibleNoNul`, a description) and to `patternMessages` and `queryParameters` in `api/src/problem.ts` (design.md §4). The route splits `q` at whitespace and passes `words` to `listStudioPosts`; the store adds the lateral document `coalesce(title, '') || E'\n' || body` and one `strpos(doc, $word) > 0` condition, with no folding yet (design.md §3). Update the route's 400 description to name `q`. Verify: tests pass; the 101-character and repeated-`q` tests fail when `q` is left out of `queryParameters` (mutation check).
- [x] 1.2 Several words, behind the planner fence. Start with a failing test: post A with "sea" in its title and "trip" in its body, post B with only "sea"; `q=sea%20trip` lists A only ("Every word must appear"). Split `q` at JavaScript `\s`, drop empty pieces, keep the first of each repeated word, and put the lateral subquery behind `OFFSET 0` (design.md §3). Then add tests:
  - `q=sea%09%20%20trip` (a tab and two spaces) lists A only ("Words split at any whitespace"); fails when the route splits with `split(' ')`
  - `q=sea%20sea` lists a post holding "sea" once ("Repeated word")
  - a body with "trip to the sea" is found by `q=sea%20trip` ("Words in any order")
  - the plan: with `loggedTestDatabase()`, capture the SQL and parameters of a three-word `listStudioPosts` call, run `EXPLAIN (VERBOSE)` on them, and assert `posts.body` appears exactly once in the plan text (the document is built, and from 1.3 folded, in one place); and that a call with `q=sea%20sea%20sea` sends one word parameter, not three. Red first: write it before adding `OFFSET 0` (the flattened plan holds the fold three times) and before deduplicating
  - `q=sea&status=published&tag=travel` lists only the published post with the tag ("With the other filters")
  - 3 matching and 2 other posts walked with `q=sea&limit=2`: the 3 matching posts, each once ("Search across pages")
  - `q=50%25` finds "50% off" and not "50 off"; `q=a_b` finds "a_b" and not "axb" ("Search characters are not wildcards"). This is a guard (`strpos` has no wildcards): prove it by switching the condition to `LIKE '%' || $word || '%'`.

  Measure the store's real SQL on 1 000 posts of 5 000 characters in a scratch table (not a test), with 1 and 50 words, with and without the fence, and record the numbers in design.md §3 and §7. Verify: tests pass; the first test fails when the word conditions are joined with `OR`, and the plan test fails when `OFFSET 0` is removed (mutation checks).
- [x] 1.3 Fold case, apostrophes and decomposed letters (design.md §2). Start with a failing test: a post titled "Їжак у Києві" is found by `q=їжак` and `q=КИЄВІ` ("Case"). Put the fold expression `normalize(casefold(translate(x, '’ʼ', '''''') COLLATE pg_unicode_fast), NFC)` (the third argument is two `'` characters, one for each of `’` and `ʼ`; a single one would delete `ʼ`) in one `sql` helper in `postgres-store.ts` and apply it to the document and to each word. Then add tests:
  - "Straße" is found by `q=STRASSE` and `q=straße` (fails if `COLLATE pg_unicode_fast` is removed, since libc `casefold` is `lower`)
  - the three spellings of м'ята find each other, and `q=м'ята` doesn't find "мята" ("Apostrophes match each other", "Apostrophe is not dropped"); red first before `translate` is added
  - a body with "і" + U+0308 is found by `q=ї` and not by `q=і` ("Decomposed letter"); red first before `normalize` is added
  - їжак, ґанок, єнот and йти are not found by `іжак`, `ганок`, `енот` and `ити`, and each is found by its own spelling ("Ukrainian letters stay distinct"); `q=café` finds "café" and not "cafe" ("Accents count"). These pass at once, so they are guards. Prove them with two mutations of the fold: stripping combining marks (`regexp_replace(normalize(x, NFD), '[\u0300-\u036f]', '', 'g')`) must break ї, й and é; `translate(x, 'ґє', 'ге')` must break ґ and є (they are separate letters with no decomposition, so mark stripping can't merge them).

  Verify: tests pass, and each guard above fails on its own mutation.
- [x] 1.4 `q` in the cursor scope (design.md §5). Start with a failing test: a `nextCursor` from `q=sea` sent with `q=trip`, with `q=Sea` and with no `q` gets 400 naming `cursor` ("Cursor from another search"). Append `:<sha256 base64url of q as sent>` to `studioScope` only when `q` is present, using `node:crypto`. Then add tests:
  - a cursor from `GET /studio/posts` sent with `q=sea`: 400 naming `cursor` ("Cursor without a search sent with one")
  - in `api/src/posts/cursor.test.ts`, the longest scope, `studio:published:<100-character tag>:publishedAt:desc:<43-character hash>`, encodes to at most 400 characters and round-trips (a guard: prove it by shrinking the limit below the measured 351)

  The existing "Defaults are the same query" test must pass unchanged. Update the "about 290" length comment in `cursor.ts` to the measured longest cursor. Document search in `api/README.md`: `q` in the table of "The studio list", the matching rules (every word, substrings, case only, the apostrophes, distinct letters), the cursor rule naming `q`, and a `curl` example. Verify: tests pass; the first test fails when the hash is left out of the scope (mutation check).

## 2. Post counts

- [x] 2.1 Add `GET /studio/posts/counts` with totals. Start with a failing test in `api/src/posts/studio-counts.test.ts`: 3 drafts and 2 published posts give 200 with exactly `{ "draft": 3, "published": 2 }` ("Totals"; before the route exists it answers 404 from `/:id`, an assertion failure). Then add tests:
  - no posts: `{ "draft": 0, "published": 0 }`
  - a published-then-unpublished post counts as a draft

  Contract, red first: the operations list in `contract.test.ts` includes `GET /studio/posts/counts` with `countStudioPosts` and the tag `studio`; the components are the 16 names with `StudioPostCounts` (integer `draft` and `published`, both required, no other properties), referenced by its 200 response. Add `countStudioPosts` to `leakyStore` in `posts.test.ts` "internal fields never leave the server" (an explicit `PostStore`, so typecheck fails without it): it adds `internalNote` to the counts, and the test requests `GET /studio/posts/counts` and expects the field gone, which proves `StudioPostCountsResponse` drops it (a guard: prove it by setting `additionalProperties: true` on that schema, which makes the serializer write unknown fields). `logging.test.ts` spreads `testStore()` and needs no change. Add `StudioPostCountsResponse` and an empty `StudioPostCountsQuery` (`additionalProperties: false`) to `schemas.ts`, `StudioPostCounts` to `api/src/openapi/components.ts`, a `countStudioPosts` store method (one `GROUP BY status` query, missing statuses filled with 0, design.md §6) and the route, registered in `studio-routes.ts` so the static path wins over `/:id`. Add the `GET /studio/posts/counts` row to the endpoint table in `api/README.md`. Verify: tests pass; the "No posts" test fails when the zero fill is removed (mutation check).
- [x] 2.2 Counts follow `tag` and `q`. Start with a failing test: with the four posts of "Counts for a search and a tag", `?q=sea` gives `{ "draft": 1, "published": 2 }` and `?q=sea&tag=travel` gives `{ "draft": 1, "published": 1 }`. Add `tag` and `q` to `StudioPostCountsQuery` with the list's rules and descriptions, and share the tag subquery and word conditions with `listStudioPosts` (design.md §6). Then add tests:
  - `?tag=Not%20A%20Slug` and `?q=`: 400 naming `tag` or `q` with the list's messages
  - `?q=sea&q=trip` and `?tag=go&tag=rust`: 400 naming `q` or `tag` with the list's messages ("Repeated parameter")
  - `?status=draft` and `?limit=5`: 400 naming `status` or `limit` (guards: prove by setting `additionalProperties: true`)
  - the plan: the same `EXPLAIN` assertion as in 1.2 for a three-word `countStudioPosts` call (`posts.body` once in the plan); a guard if the counts reuse the list's helper, proved by removing `OFFSET 0`
  - the counts for `q=sea` equal the number of posts a walk of `?q=sea&status=draft` and `?q=sea&status=published` lists ("Counts agree with the list")

  Record the counts query's 1-word and 50-word times next to the list's in design.md §7 (same scratch measurement as 1.2). Contract, red first: "keeps path and query parameters expanded" lists exactly `tag` and `q` on `GET /studio/posts/counts`, and the route documents 400 ("Post counts"). Document the counts in "The studio list" of `api/README.md` (what they follow, a `curl` example). Verify: tests pass; the first test fails when the counts query ignores the words (mutation check).

## 4. Code review follow-ups

- [x] 4.1 Ignore stress marks (the owner's choice after the first code review): `q=за`, `q=замок`, `q=за́мок` and `q=замо̀к` each find "за́мок" and "замок". Start with a failing test in `studio-search.test.ts` ("Stress marks are ignored"): `q=замок` found only "замок". Drop U+0301 and U+0300 after NFC in the fold (design.md §2). Verify: tests pass; leaving U+0300 out of the list fails the test (mutation check). Update the spec requirement, proposal, design, README and the `q` description.
- [x] 4.2 Fixes from the second code review. Start with a failing test: a word of stress marks only (`q=%CC%81`, `q=sea%20%CC%81`) lists no post ("Word of stress marks only"; it listed every post). Wrap the folded word in `NULLIF(..., '')`. Add a guard for decomposed "cafe" + U+0301 against "cafe" ("Accent typed as a separate mark"), proved by moving the mark removal before NFC. Narrow the spec requirement to marks that stay separate after NFC, and update design §2 and §7, the backlog's timings, the test group name, `StudioCountQuery` to `StudioPostCountsQuery`, and the leak test's position-dependent `.at(-2)`. Verify: tests pass; removing `NULLIF` fails the first test (mutation check).

## 3. Integration and backlog

- [x] 3.1 In `docs/backlog.md`, remove roadmap item 1 (this change) and renumber the rest, and extend "Studio list indexes" with the search case from design.md §7 (generated folded column, `pg_trgm` GIN index, `strpos` to `LIKE` with escaped wildcards). Verify: `npm test`, `npm run lint`, `npm run typecheck`, `npm audit --audit-level=high` and `openspec validate add-studio-search-and-counts --strict` pass under Node 26; `npm run typecheck -w studio` passes with the regenerated client; `git diff main -- api/openapi.yaml` shows only the `q` parameter, the counts operation and the `StudioPostCounts` component.

## Workflow follow-up

- Code review (`requesting-code-review`), then `openspec-archive-change`, then `finishing-a-development-branch`.
