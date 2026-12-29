# Tasks

Every behaviour task starts with the named test run red on an assertion (not a missing module or a 400 the test didn't expect to check), then makes it green, then proves one mutation turns it red again. Run checks under Node 26 (`export PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH"`). Commit after each task once `npm test`, `npm run lint` and `npm run typecheck` pass for the touched workspaces. UI tasks also run `.agents/skills/impeccable/scripts/impeccable detect --json --changed` in `studio/` and fix its findings before committing.

## 1. API: sort by title

- [ ] 1.1 Order by title. Start with "Titles A to Z", "Titles Z to A" and "Untitled posts last" (one page, `limit=20`) in `api/src/posts/posts.test.ts`. They are red because `sort=title` gets 400. Add `title` to the studio sort enum in the route schema and `api/openapi.yaml`, order by `(title IS NULL), title COLLATE "uk-x-icu", id` in `postgres-store.ts`, regenerate `api/openapi.yaml` and `packages/api-client`, and change the "Bad filter or sort value" test to `sort=status`. Mutation: `COLLATE "C"` turns "Titles A to Z" red. Verify: API tests and the contract test pass.
- [ ] 1.2 Page by title. Start with the walks "Untitled posts last" (`limit=1`, both orders), "Same title" and "Titled post deleted between pages", plus a cursor from `sort=title` sent with `sort=createdAt` (400). They are red because the cursor can't hold a title. Give `decodeCursor` a title mode (1 to 200 code points, no NUL, or null), add the two-case cursor condition with the collation on both sides, and add an `EXPLAIN (VERBOSE)` test that the row comparison names `uk-x-icu`. Mutation: dropping the collation from the comparison turns the `EXPLAIN` test red, and a reversed `cmp` for nulls turns the untitled walk red. Verify: `api/src/posts/cursor.test.ts` covers the new mode's bad values (a number, 201 code points, NUL).
- [ ] 1.3 Longest cursor. Start with "Longest title in a cursor" (200 emoji, 100-character tag and q). It is red at the 400-character limit. Raise the cursor limit to 1,500 in `cursor.ts` and the contract, with a test that the built cursor is under it, and regenerate the client. Mutation: a limit of 1,400 turns the test red. Update `api/README.md` (sort values, cursor length) and add `(title COLLATE "uk-x-icu", id)` to the indexes item in `docs/backlog.md`.

## 2. Studio: address, data and dates

- [ ] 2.1 Address with search and title sort. Start with `studio/src/list/query.test.ts` cases for:
  - `q` read and written by `listHref` after `tag`
  - a blank `q` (spaces, a tab) dropped
  - 101 letters and NUL invalid, 51 emoji valid
  - a repeated `q` invalid
  - `sort=title` valid
  - the cursor limit taken from the contract's new 1,500

  They are red against the current `readListQuery`. Implement them, with the header rule helper (`sortLink(query, column)`: flips the sorted column's order, starts A to Z or newest first otherwise). Mutation: counting `q` with `.length` turns the emoji case red.
- [ ] 2.2 Counts call. Start with `studio/src/api/posts.test.ts` cases: `countPosts({ tag, q })` sends only those, returns `{ draft, published }`, and throws a message without the API's `detail` on 500, a non-JSON body or a timeout. Red with a stub returning zeros. Implement with the generated `countStudioPosts`. Mutation: sending `status` turns the "Counts ignore the status" case red.
- [ ] 2.3 Relative dates. Start with `studio/src/format/date.test.ts` cases:
  - just now, including a future date
  - 1 minute, 59 minutes
  - 1 hour, 23 hours
  - 1 day, 6 days 23:59:59, then exactly 7 days giving `21 Dec 2026`
  - winter and summer London days for the short date

  Red with a stub. Implement `formatRelative(iso, now)` and `formatShortDate`. Mutation: `numeric: 'auto'` turns the 1-day case red ("yesterday").

## 3. Components

- [ ] 3.1 Install the components. Record the list page's first-load JS from `next build` in design.md §1 first. Add `@base-ui/react` 1.10.0, `class-variance-authority` 0.7.1, `cn` 0.5.2, `lucide-react` 1.96.0 and `tw-animate-css` 1.5.0 (dev) at exact versions. Write `studio/components.json` by hand, then run `npx shadcn@4.24.1 add button badge input table dropdown-menu alert-dialog select`, and revert any `globals.css` rewrite. Start with a test in `e2e/styles.test.ts` that every colour token named in `src/components/ui/` is defined in `@theme`. It is red until the missing tokens get light and dark values with AA contrast checks. Mutation: removing `--color-popover` turns it red. Verify: `npm audit` shows no new advisory, and the build passes. Note in the studio README how components are added and updated.

## 4. Studio: the list page

- [ ] 4.1 Layout and status links with counts. Start with page tests:
  - 1280 px shows a sidebar with All 3, Drafts 1 and Published 2 for the fake API's counts, with the current status marked
  - 375 px shows them as tabs
  - "Keeps the tag", "Defaults", "Counts fail" and "Two loads"

  They are red against the current page. Teach the fake API `GET /studio/posts/counts` and `q`. Build the shell (sidebar or top bar, "Posts" heading), request list and counts in parallel, and remove `list-form.tsx`. Update `studio/PRODUCT.md` (Capabilities, and the JavaScript principle as decided). Mutation: passing `status` to the counts turns "Counts ignore the status" red. Run the detector.
- [ ] 4.2 Table, stacked rows and sorting. Start with page tests:
  - "Laptop width" (header cells), "Phone row" and "Sort by title"
  - "Reverse the current sort" and "Status doesn't sort"
  - "Sort select on a phone" (JavaScript on; without it, the phone keeps the status tabs and paging but not the select, as the spec allows)
  - "Drafts, oldest created first"

  Red first. Build `post-list.tsx` (client) with both markups from server-computed date strings, the header links with `aria-sort` and arrows, and the untitled look unchanged. Mutation: `aria-sort` on the wrong header turns "Sort by title" red. Run the detector.
- [ ] 4.3 Dates in the list. Start with page tests:
  - "Hours ago", using a fake API post updated three hours before the request
  - "Winter time on hover" (the `title`)
  - "Sorted by publication date, never published"

  Red first. Pass `{ text, exact, iso }` from the page. Mutation: showing `formatDateTime` as the text turns "Hours ago" red. Also check that the page logs no hydration error. Run the detector.
- [ ] 4.4 Search. Start with page tests:
  - "Type a search" (JavaScript on, waits for the debounce, checks one `replace` history entry)
  - "Clear the search", "Blank search" and "Search too long"
  - "No match for a search"
  - "No JavaScript" (Enter sends the form)
  - "Next page with filters" and "Cursor from another query" with `q`

  Red first. Build `search-field.tsx` and the tag chip, and carry `q` through paging and messages. Mutation: `router.push` instead of `replace` turns the history check red. Update the studio README (search, counts, address rules). Run the detector.
- [ ] 4.5 Phone width and no JavaScript. Start with the updated "Phone width" test (tabs, menu button visible, no sideways scroll at 375 px with the long-title fixtures) and the extended "No JavaScript" walk. Fix what is red. Mutation: removing `wrap-anywhere` from the title turns the width test red. Run the detector.

## 5. Studio: row actions

- [ ] 5.1 Server Actions. Start with Vitest cases for the action helpers, run against a fake `fetch`:
  - a non-UUID id is refused with no request
  - publish sends `PUT`, unpublish and delete send `DELETE`
  - 404 is done for unpublish and delete and a failure for publish
  - 500 and a timeout fail
  - nothing from the API's body is returned

  Red with stubs. Implement `src/app/actions.ts` (thin wrappers that call `refresh()` on success) over the tested helpers. Add the fake API's `/actions/` variant (state, `POST /__reset`, failures by id, a delay option) and the studio server on 3203 with `SITE_URL`. Mutation: treating publish 404 as done turns its case red.
- [ ] 5.2 Row menu and View on site. Start with page tests on 3203:
  - "Menu of a draft"
  - "Menu of a published post" (keyboard, Escape, focus back)
  - "Published post" (new tab URL)
  - "No site address" (on 3200)
  - the menu button's accessible name for a titled and an untitled post

  Red first. Build the menu. Mutation: offering View on site for drafts turns "Menu of a draft" red. Run the detector.
- [ ] 5.3 Publish and unpublish. Start with page tests on 3203:
  - "Publish a draft": "Published" shows while the fake API delays, then the list and counts are requested again
  - "Publish fails" (500): the row is back to "Draft", with an alert naming "Plans"
  - unpublish, the same pair
  - "Error details stay hidden"

  Red first. Implement `useOptimistic` and the alert. Mutation: skipping `refresh()` turns the "requested again" check red. Run the detector.
- [ ] 5.4 Delete. Start with page tests on 3203:
  - "Delete a post": the row is gone during the delay, `DELETE` is sent, then the list and counts are requested again
  - "Cancel" (button and Escape, no `DELETE`)
  - "Delete fails" (500 and no answer within the timeout): the row is back, with an alert
  - "Back after a delete"
  - the dialog title for an untitled post

  Red first. Build the dialog. Mutation: removing `refresh()` turns "Back after a delete" red. Update the studio README (row actions, `SITE_URL`). Run the detector.

## 6. Integration

- [ ] 6.1 Run `npm test`, `npm run lint`, `npm run typecheck`, `npm audit` and `openspec validate upgrade-studio-post-list --strict` from the repo root. Record the list page's first-load JS after the change in design.md §1, and run the detector on the changed pages once more. Check the page by hand against the local API at 1280 and 375 px in light and dark, with screenshots, and update `docs/backlog.md`: the router-cache item now covers only the editor, and the missing-tokens item is done.

## Workflow follow-up

- `requesting-code-review` on the branch's commits, then `openspec-archive-change`, then `finishing-a-development-branch`.
