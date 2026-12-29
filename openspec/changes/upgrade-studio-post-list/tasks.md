# Tasks

Each behaviour task works in this order:
1. Run the named test and see it fail on an assertion. A missing module doesn't count, and neither does a 400 the test didn't mean to check.
2. Make it pass.
3. Prove that the named mutation turns it red again.

Run checks under Node 26: `export PATH="$HOME/.nvm/versions/node/v26.15.0/bin:$PATH"`. Commit after each task, once `npm test`, `npm run lint` and `npm run typecheck` pass for the touched workspaces. UI tasks also run `.agents/skills/impeccable/scripts/impeccable detect --json --changed` in `studio/` and fix its findings before committing.

## 1. API: sort by title

- [x] 1.1 Order by title. Start with "Titles A to Z", "Titles Z to A" and "Untitled posts last" (one page, `limit=20`) in `api/src/posts/studio-title-sort.test.ts`. They are red because `sort=title` gets 400. Then:
  - add `title` to the studio sort enum in the route schema and `api/openapi.yaml`;
  - in `postgres-store.ts`, branch the title sort's ordering (`(title IS NULL), title COLLATE "uk-x-icu", id`) and its cursor value (the title, not `sortValueText`);
  - regenerate `api/openapi.yaml` and `packages/api-client`;
  - change the "Bad filter or sort value" test to `sort=status`.

  Mutation: `COLLATE "C"` turns "Titles A to Z" red.
- [x] 1.2 Page by title. Start with:
  - "Alphabetical across pages" (`limit=1`, both orders)
  - the "Untitled posts last" walk, "Same title" and "Titled post deleted between pages"
  - a cursor from `sort=title` sent with `sort=createdAt` (400)

  They are red because the cursor can't hold a title. Give `decodeCursor` a title mode (1 to 200 code points, no NUL, or null) and add the two-case cursor condition with `uk-x-icu` on both sides. `api/src/posts/cursor.test.ts` covers the new mode's bad values (a number, 201 code points, NUL). Mutations: dropping the collation from the comparison turns "Alphabetical across pages" red, and swapping the null case's comparison turns the untitled walk red.
- [x] 1.3 Studio cursor limit. Start with:
  - "Longest title in a cursor", both cases (200 emoji; 200 `U+0001`), with a 100-character tag and q
  - "Studio cursor too long" (2,049)
  - "Public cursor limit unchanged" (401 on `GET /posts`)
  - a `decodeCursor` unit test that a valid crafted 2,048-character cursor is accepted

  The worst cases are red at 400. Give `decodeCursor` a per-call limit (studio 2,048, public 400) and set the studio route's `cursor` `maxLength` to 2,048 in the schema and contract, then regenerate. Mutation: a studio limit of 1,900 turns the `U+0001` case red. Update `api/README.md` (sort values, studio cursor length). In `docs/backlog.md`, add `(title COLLATE "uk-x-icu", id)` to the indexes item and a line on rejecting control characters in titles.

## 2. Studio: address, data and names

- [x] 2.1 Address with search and title sort. Start with `studio/src/list/query.test.ts` cases for:
  - `q` read and written by `listHref` after `tag`
  - a blank `q` (spaces, a tab) dropped
  - 101 letters and NUL invalid, 51 emoji valid
  - a repeated `q` invalid
  - `sort=title` valid
  - a 2,048-character cursor valid, 2,049 invalid
  - `sortLink(query, column)`: flips the sorted column, starts title at asc and dates at desc

  They are red against the current code. Mutation: counting `q` with `.length` turns the emoji case red.
- [x] 2.2 Counts call. Start with `studio/src/api/posts.test.ts` cases: `countPosts({ tag, q })` sends only those, returns `{ draft, published }`, and throws a message without the API's `detail` on 500, a non-JSON body or a timeout. They are red with a stub that returns zeros. Implement with the generated `countStudioPosts`. Mutation: sending `status` turns "Counts ignore the status" red.
- [x] 2.3 Dates and names. Start with `studio/src/format/date.test.ts` cases:
  - `formatRelative(iso, now)`: just now (and a future date), 1 and 59 minutes, 1 and 23 hours, 1 day, 6 days 23:59, then exactly 7 days giving the short date
  - `formatShortDate` on winter and summer London days
  - `postName`: `"Hello"` in quotes, and `the post from 27 December 2026` for an untitled post

  They are red with stubs. Mutation: `numeric: 'auto'` turns the 1-day case red ("yesterday").

## 3. Components

- [x] 3.1 Set up shadcn. Record `firstLoadUncompressedJsBytes` for `/` from `.next/diagnostics/route-bundle-stats.json` (today 467,207) in the studio README draft. Then:
  - add `@base-ui/react` 1.10.0, `class-variance-authority` 0.7.1, `cn` 0.5.2, `lucide-react` 1.96.0 and `tw-animate-css` 1.5.0 (dev) at exact versions;
  - add the `@/*` alias to `studio/tsconfig.json` and write `studio/components.json`;
  - import `tw-animate-css` (no copy of shadcn's CSS was needed: Tailwind's built-in variants cover Base UI's attributes, as the class guard below proves);
  - run `npx shadcn@4.24.1 add button badge input table dropdown-menu alert-dialog sheet popover` and revert any `globals.css` rewrite.

  Start with the guard test that scans `src/components/ui/` for colour utilities, `var(--…)` and custom variants. It is red until the tokens exist (light and dark, E's slate and orange palette from design.md §7, with the primary moving from blue to orange, plus `ink` and `accent-fill` pairs), and so do the raw-variable aliases and the variants. Update the existing colour assertions in `e2e/styles.test.ts` to the new values. Then make the copied components pass lint and typecheck. Mutation: removing `--color-popover`, or the `data-open` variant, turns the guard red. Verify: `npm audit` shows no new advisory, and the build passes. Note in the studio README how to add and update components.
- [x] 3.2 Component styles. Start with `e2e/styles.test.ts` cases on a test-only fixture route or the list page once it uses them:
  - the menu, dialog, badge and destructive button colours in light and dark
  - AA contrast for each new text and background pair
  - with `prefers-reduced-motion: reduce`, the open menu's `animation-name` is `none`

  They are red until the values and the reduced-motion rule are set. Mutation: deleting the reduced-motion rule turns that case red. If a fixture route is used, it is removed in 4.1.

## 4. Studio: the list page

- [x] 4.1 Layout, status tabs and counts. Start with page tests:
  - "Counts for a search", "Counts ignore the status", "Counts fail" and "Two loads"
  - "Keeps the tag", "Defaults" and "Unknown query parameter"
  - the current status with `aria-current="page"`: at 1280 px in the status panel, at 1024 px as a tab above the toolbar (no panel), and at 375 px as a tab
  - the rail present at both 1024 and 1280 px, and absent at 375 px

  They are red against the current page. Teach the fake API `GET /studio/posts/counts`, `q`, `sort=title` and dates relative to each request. Remove the `javaScriptEnabled: false` settings. Add "Rail on a laptop", "Navigation on the 404 page" and "No navigation bar on a phone" to the tests above. Build the shell from mockup E (`mockups/rail.html`): `sections.ts` and the rail in the root layout (1024 px and up), the status panel with count chips at 1280 px and up, the status tabs from 1024 through 1279 px and below 1024 px, and the phone's top (large heading, text tabs with counts) from `mockups/phone.html`. Request list and counts in parallel, and remove `list-form.tsx`. Update `studio/PRODUCT.md`: Capabilities, the JavaScript principle as the owner put it, and the look (light, spacious, section rail, slate with one bright orange accent, both themes). Mutation: passing `status` to the counts turns "Counts ignore the status" red. Run the detector.
- [x] 4.2 Table, stacked rows and sorting. Start with page tests:
  - "Laptop width" (at 1024 and 1280), "Status tabs between laptop widths", "Phone row", "Phone row sorted by title" and "Titles are not links yet"
  - "Sort by title" (`aria-sort` on the `th`, and on no other), "Reverse the current sort" and "Status doesn't sort"
  - "Sort select on a phone" and "Drafts, oldest created first"
  - "Untitled draft" and "Untitled post once published", rewritten for text titles
  - "Long title", "Many tags" (the "+2" popover) and "Same height"

  They are red first. Build `post-list.tsx` (client) with both markups from server-computed date strings, the header links with arrows, the phone's compact rows, and the sort button with its bottom sheet (`mockups/phone.html`). Mutations: `aria-sort` on the `a` instead of the `th` turns "Sort by title" red, and dropping the empty tag line turns "Same height" red. Run the detector.
- [x] 4.3 Dates in the list. Start with page tests:
  - "Hours ago"
  - "Winter time exact" (accessible text and `title`) and "Summer time exact"
  - "Sorted by publication date, never published"

  They are red first. Pass `{ text, exact, iso }` from the page. Mutation: dropping the visually hidden exact text turns "Winter time exact" red. Also check that the page logs no hydration error. Run the detector.
- [x] 4.4 Search. Start with page tests:
  - "Type a search" (focus and caret kept, one `replace` and no new history entry)
  - "Rapid typing", "Clear the search", "Back and Forward" and "Navigation during the pause"
  - "Blank search", "Search too long" and "NUL in the search"
  - "No match for a search", "Next page with filters" and "Cursor from another query" with `q`
  - "Follow a tag", "Remove the tag" (the chip) and "Tag no post carries"

  They are red first. Build `search-field.tsx` (§5) and the tag chip, and carry `q` through paging and messages. Mutations: keying the input by `q` turns the focus check red, and not cancelling the timer on navigation turns "Navigation during the pause" red. Update the studio README (search, counts, address rules). Run the detector.
- [x] 4.5 Phone fit. Start with "Phone width" and "Touch targets" (the list and the sort sheet; the row sheet joins in 5.2) at 375 px with the long-title fixtures. Fix what is red. Mutation: removing the two-line clamp from the phone title turns "Phone width" red (with the 200-character title). Run the detector.

## 5. Studio: row actions

- [x] 5.1 Server Actions. Start with Vitest cases for the action helpers against a fake `fetch`:
  - a non-UUID id is refused with no request
  - publish sends `PUT`, unpublish and delete send `DELETE`
  - 404 is done for unpublish and delete, and `gone` for publish
  - 500 and a timeout fail
  - nothing from the API's body is returned

  They are red with stubs. Then:
  - implement `src/app/actions.ts` (wrappers that call `refresh()` on success and on `gone`);
  - add the fake API's `/actions/` variant (state, `POST /__reset`, 500, 404 and no-answer failures by id, a delay option);
  - add the studio server on 3203 with `SITE_URL`;
  - add `SITE_URL` to the README's dev command.

  Mutation: treating publish 404 as done turns its case red.
- [x] 5.2 Row menu and View on site. Start with page tests on 3203:
  - "Menu of a draft"
  - "Menu of a published post" (keyboard, Escape, focus back)
  - "Touch targets" extended to the row sheet's tag links and actions
  - "Menu on a phone" (bottom sheet with title, status, tag link), "Exact dates on a phone" and "Untitled post on a phone" (the slug in the sheet)
  - "Published post" (the new tab's URL)
  - "No site address" (on 3200)
  - the menu button's name for a titled and an untitled post

  They are red first. Build the menu: the dropdown on a laptop, the bottom sheet on a phone. Mutation: offering View on site for drafts turns "Menu of a draft" red. Run the detector.
- [x] 5.3 Publish and unpublish. Start with page tests on 3203:
  - "Publish a draft" (optimistic badge during the delay, the requests that follow, the announcement)
  - "Row busy" (`aria-busy`, disabled menu, another row's menu opens)
  - "Publish fails", "Focus after a failure" and "Success stays visible"
  - "Publish a deleted post" (404: refreshed, gone, the message)
  - the same success and failure pair for unpublish
  - "Error details stay hidden" and "Untitled post fails"

  They are red first. Implement `useOptimistic`, the pending set and the sticky message bar (success for five seconds, failures until dismissed). Mutations: skipping `refresh()` on `gone` turns "Publish a deleted post" red, and not disabling a pending row's menu turns "Row busy" red. Run the detector.
- [x] 5.4 Delete. Start with page tests on 3203:
  - "Delete a post" (gone during the delay, `DELETE` sent, refreshed, announced)
  - "Cancel" (button and Escape, focus back, no `DELETE`)
  - "Delete fails" (500, and no answer within the timeout)
  - "Focus after a delete" and "Back after a delete"
  - the dialog title for an untitled post

  They are red first. Build the dialog and the focus moves. Mutation: removing `refresh()` turns "Back after a delete" red. Update the studio README (row actions, `SITE_URL`). Run the detector.

## 6. Integration

- [x] 6.1 Final checks. From the repo root, run:
  - `npm test`, `npm run lint`, `npm run typecheck` and `npm audit`
  - `openspec validate upgrade-studio-post-list --strict`

  Then:
  - report the before and after `firstLoadUncompressedJsBytes` for `/` in the studio README and the pull request description;
  - run the detector on the changed pages once more;
  - check the page by hand against the local API at 1280, 1024 and 375 px in light and dark, with screenshots;
  - update `docs/backlog.md`: the router-cache item now covers only the editor, the missing-tokens item is done, and the editor item names the title link to `/posts/{id}`.

## Workflow follow-up

- `requesting-code-review` on the branch's commits, then `openspec-archive-change`, then `finishing-a-development-branch`.
