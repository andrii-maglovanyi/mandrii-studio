# Tasks

Every studio e2e run, mutation checks included, starts with `npm run build -w studio` and frees ports 4020 and 3200-3203 first (never 3000, 3001, 3002 or 5432). Each task starts red on an assertion (not a missing module), goes green, and ends with a rebuilt mutation that turns the new tests red. Commit after each task, once `npm test`, `npm run lint` and `npm run typecheck` pass.

## 1. Toasts

- [x] 1.1 Success toast replaces the message under the toolbar (design.md §1). Start red in a new `e2e/toasts.test.ts` (`e2e/messages.test.ts` holds the list's page messages):
  - publishing "Plans" on Drafts shows a toast reading `Published "Plans".` in a polite live region;
  - with `page.clock`, the toast is still there at 4.9 s and gone at 5 s;
  - the table header's `boundingBox()` is the same before, with the toast shown, and after it goes;
  - at 1280 px the toast's right and bottom edges are 24 px from the window's; at 375 px it is 16 px from both sides and 16 px from the bottom, and 50 px from the bottom with `--toast-safe-bottom` set to 34 px; its Dismiss button is at least 44 by 44 px;
  - focus stays on the row's menu button.

  Then make them pass: a new `src/components/ui/toast.tsx` (provider, viewport, toast) on Base UI's Toast. `PostList` renders the provider around a new inner `PostListContent`, which holds today's state and `run()` and calls `useToastManager()`. `Feedback`'s message goes and the busy bar stays. Update the existing success checks in `publish.test.ts` and `delete.test.ts` from "under the toolbar" to the toast. Mutations: put the old inline message back (header moves), set the timeout to 6 s, and drop the safe-area property from the phone's bottom offset.
- [x] 1.2 Failures stay, replace and limit (design.md §1). Start red in `e2e/toasts.test.ts`:
  - a failed delete shows `Couldn't delete "Hello". Try again.` in an assertive region, still there after 10 s (clock), and Dismiss removes it;
  - a failed publish of "Plans" followed by a successful one leaves only `Published "Plans".`;
  - the problem's `detail` never shows;
  - the untitled post's failure text;
  - four failures in a row leave three visible and the oldest `data-limited`, not visible and `inert`, and dismissing one shows it again;
  - four failures, then a successful retry of the first post: `Published "…".` is visible and last in the viewport, and no toast names that post's failure;
  - a success hovered as it appears, for 8 s, is still shown; 4.9 s after the pointer leaves it is still shown, and at 5 s it is gone;
  - the same with focus moved into the toasts with F6 and then out.

  Then make them pass: a map from post id to its current toast id; a new result closes the old toast and adds one with a fresh id; failures get timeout 0 and `priority: 'high'`; `unlessError` goes. Mutations, each rebuilt and red: replace a post's toast with a same-id `add()` (the retried success stays hidden), don't close the old toast (two toasts name the post), set the failure timeout to 5,000, set `priority: 'low'`, close the toasts when focus leaves them (the focus test goes red), make the toasts unreachable by the pointer (`pointer-events-none`: the hover test goes red), and give successes timeout 0 (the 5 s check goes red). The clock checks stop the page clock once the toast shows and its confirmation's backdrop has gone, then check it is open at 4 s and closed at 6 s: Base UI can start the timer a moment after the toast appears, and a closed toast never finishes fading on a stopped clock, so only open toasts count. Mutations for the 5 s check: 3.5 s and 7 s timeouts.

## 2. Publish and Unpublish ask first

- [x] 2.1 One dialog for Publish, Unpublish and Delete (design.md §2). Start red in `e2e/publish.test.ts` on a laptop and a phone:
  - choosing Publish for "Plans" opens `Publish "Plans"?` with "It will appear on the public site.", Cancel is focused, the other button is "Publish", the row still reads "Draft", and the fake API has received no publication request;
  - Unpublish for "Hello" opens `Unpublish "Hello"?` with its text, Cancel focused and an "Unpublish" button;
  - pressing Enter straight away closes the dialog and sends nothing;
  - the untitled post's title is `Publish the post from 27 December 2026?`;
  - Cancel and Escape close it, focus is on the row's menu button, and no request is sent;
  - confirming publishes as before.

  Update the existing publish, unpublish and focus tests to confirm in the dialog. Then make them pass: the Delete dialog's state becomes `{ row, action }`, with text per action and Cancel focused in all three. Mutations: call `run()` from the menu again (the request is sent before confirming), and put the confirm button first so it gets focus (the Cancel-focused checks go red). Confirming Publish or Unpublish returns focus to the row's menu button while the row waits; only a confirmed Delete leaves focus to the list.

## 3. Header and hovered rows

- [x] 3.1 Header labels over a hairline, rows with a rounded hover fill (design.md §3). Start red in `e2e/styles.test.ts`, over the four setups in `e2e/theme-setups.ts`:
  - the header cells' background is transparent, the unsorted labels are in the muted text colour, and the header has a 1 px bottom border in the hairline colour;
  - body cells have no bottom border;
  - a hovered row's cells have the muted background, its first and last cells have a 10 px outer radius, and another row's cells are transparent;
  - a row with its menu open has the same fill;
  - the gap between the header's bottom and a hovered first row's fill is at least 4 px.

  Then make them pass in `post-list.tsx` (`border-separate border-spacing-0`, a spacer row, the fill on the cells). Check that `e2e/table.test.ts`'s same-height and centred-title tests still pass. Mutations: put `bg-muted` back on the header cells, drop the spacer row, and drop `border-separate` (cells keep a computed radius in a collapsed table but don't paint it, so the test also checks `border-collapse: separate`).

## 4. The list at larger text

- [x] 4.1 Switch by the list's width (design.md §4). Start red in a new `e2e/text-size.test.ts`, with `page.addStyleTag` setting the root font size:
  - at 125%, with the content column measured and the window sized so it is 1 px short of 47.5 rem, the list shows the compact rows and the sort button; at exactly 47.5 rem it shows the table, with a Title column of at least 16 rem;
  - at 200% and 1024 px, there is no table, every title's box is non-empty, the sort button shows, a row's menu opens as the bottom sheet, and the page doesn't scroll sideways;
  - at default text, 1023 px still has no table and 1024 px has one (the existing `layout.test.ts` checks).

  Then make them pass: `PageMain` becomes `@container/main`; the table, the compact rows and the sort button switch on `lg:@min-[47.5rem]/main`; the Title `th` gets `min-w-64`. Mutations: set the threshold to 47rem (the 1 px case shows the table) and to 48rem (the exact case shows rows), and drop the container condition (200% shows the table). The 200% case also needed the toolbar from 4.2 not to overflow at 1024 px: the search and sort row wraps and the search field may shrink (`max-w-full`); removing both makes the page 1,166 px wide (red), and either one alone is enough.
- [x] 4.2 Phone tabs scroll and the toolbar wraps (design.md §5). Start red in `e2e/text-size.test.ts` at 375 px with 200% text:
  - the page's `scrollWidth` is at most its `clientWidth`;
  - the status tab row's `scrollWidth` is greater than its `clientWidth`, and scrolling it shows Published;
  - the search field is at least as wide as its placeholder text, and the sort button sits below it.

  Add the 1280 px case at 200% text: the toolbar is no wider than the content column. Then make them pass in `status-nav.tsx`, `page.tsx` and `search-field.tsx`. Mutations: drop the tab row's overflow (`overflow-y-hidden` alone already makes the row scroll, as CSS turns the other axis to `auto`, so both go), and put back the fixed-width search without the wrapping row (the placeholder and 1280 px checks go red). The toolbar part was written in 4.1, whose 200% check needed it.

## 5. Touch targets and named sizes

- [x] 5.1 44 px targets on coarse pointers from 1024 px (design.md §6). Start red in a new `e2e/touch.test.ts` with `hasTouch: true` at 1280 px and a tag filter:
  - the status panel links, search field and sort header links are at least 44 px tall;
  - Remove tag and the row menu buttons are at least 44 by 44.

  The same block with a mouse checks the compact sizes: menu buttons 32 by 32, search 38 px tall. Then make them pass with `pointer-coarse:` classes. Mutation: drop one `pointer-coarse:` class each from the search and the menu button.
- [x] 5.2 Named text sizes and radii (design.md §6). Start red with a new unit test in `src/app/sizes.test.ts` (`classes.test.ts` lives in `src/components/ui`): no file under `src/app` uses an arbitrary `text-[…rem]` or `rounded…-[…px]` class, and the named ones (`text-meta`, `text-control`, `text-sheet-title`, `text-page-title`, `rounded-tile`, `rounded-sheet`) exist in `globals.css`'s `@theme`. Then make it pass: add the tokens and replace the classes. The existing style and screenshot checks keep their assertions (refactor). Mutations: put one `text-[0.8125rem]` back, and give `--text-meta` a line height (a named size would then change line heights the arbitrary sizes left alone). The laptop `h1` is `text-3xl/tight`, the same 1.875rem and line height as before.

## 6. Test fix

- [x] 6.1 `e2e/menu.test.ts` waits before measuring (design.md §7). First show the gap: with the sheet's links and buttons temporarily removed, the current test passes with zero targets. Then wait for the expected link and button counts with `toHaveCount` before `all()`, and add `reducedMotion: 'reduce'` to the describe block. The same mutation now fails. Then restore the sheet and rebuild, and the test passes. It waits for the exact targets: the tags Go and Notes, View on site (the actions server sets `SITE_URL`), Unpublish and Delete.

## 7. Docs and checks

- [x] 7.1 Update `studio/README.md` (toasts, confirming Publish and Unpublish, the container switch, `pointer-coarse:` sizes, named sizes) and `docs/backlog.md`: remove the done "Studio list polish" bullets and the `menu.test.ts` item, and keep the Date column item for `add-studio-date-column`. Verify each README statement against the code.
- [x] 7.2 Screenshots against the real API with a studio build on a free port: 1280, 1024 and 375 px, light and dark, plus 1024 and 375 px at 200% text. Compare them with `mockups/*.png` and record differences in this file. Record one short video (the `browser-recording` workflow) of menu, confirmation, action and toast, with the toast paused under the pointer, and add its path here.
  Done on 2026-12-30 at 515726c, in `evidence/`: the real API on port 3010 (the owner's database), the studio build on port 3012. Compared with the mockups:
  - The table, header hairline and hovered row (`1280-*.png`, `1024-*.png`), the phone rows (`375-*.png`) and the 200% text layouts (`1024-light-200.png`, `375-light-200.png`) match `mockups/`.
  - The real list has only two drafts, so published badges and dates show only in the recording.
  - `1280-light-dialog.png`: Cancel is focused but shows no ring when the dialog was opened with the pointer (the ring is `:focus-visible`, so it shows from the keyboard); the mockup drew it. Expected browser behaviour, no change.
  - `publish-toast.webm` (frames, one a second, in `publish-toast-frames.png`), re-recorded after the code review with a drawn pointer and a seconds counter, as video shows no pointer: menu, confirmation, the toast for 1.5 s, the pointer on it for 7 s with the toast still there, then the pointer away and the toast gone about 3.5 s later, the time it had left. Recorded against the e2e fake API (the actions server on port 3203), not the real API: publishing a real post would set its first publication date for good.
- [x] 7.3 Impeccable `audit` (with the detector, `impeccable detect --json --changed` from `studio/`) on the list page. Fix P0 and P1 findings in this change, test first, and add P2 and P3 to `docs/backlog.md`. Run `npm test`, `npm run lint`, `npm run typecheck` and `openspec validate polish-studio-list --strict`, and record the output.

  Done on 2026-12-30: 18/20 (15/20 before), P0 0, P1 0, P2 0, P3 2 (both in `docs/backlog.md`). The detector found 0 issues on the changed source files and on 9 rendered scans (1280, 1024 and 375 px; `/`, `?tag=rows`, `?tag=long`). Report: `studio/.impeccable/audit/2026-12-30T08-12-41Z__studio.md` (git-ignored). Checks: `npm run lint` clean, `npm run typecheck` clean, `openspec validate polish-studio-list --strict` valid, `openspec validate --specs --strict` 19 passed, `npm test` exit 0 (API 39 files with 886 tests; web 43 unit and 48 e2e; studio 126 unit and 265 e2e).

## Code review fixes (2026-12-30)

Each started red and has a rebuilt mutation that turns it red again (commits 006ca7b, bd43981).

- The status tabs' scrolling row clipped the focus outline; it is now drawn inside each tab. F6 focused the toasts with no outline; the viewport now shows the ring. `e2e/focus.test.ts` reads the ring's pixels on all four sides (`e2e/focus-ring.ts`), with the rail's Posts link as the check that sees an unclipped ring.
- A result no longer takes focus from a control the owner moved to while the action waited, such as another row's dialog: it moves focus only while focus is still on the acting row's button, its closing dialog, nowhere, or the heading.
- The timing tests stop the page clock 1 s ahead of its reading (a stop in the past fails) and count from the toast's appearance, recorded in the page, so they check 4.9 s and 5 s exactly, as the spec says; 15 repeats pass. The pause tests pause halfway, so a timer that restarts from zero fails them (mutation in Base UI's `store.js` and `store.mjs`). Mutations: 4.85 s and 5.15 s timeouts.
- Second review: the inset ring crossed the first and last characters of wide tabs ("All 42" had 0.2 px of room). The tabs got 4 px of inline padding, and a test keeps the label and count at least 3 px inside each tab at 375 and 1024 px (red without the padding).
- Phone confirmation tests: Cancel focused and nothing sent, and Cancel or Escape return focus to the compact row's button.
- The success test also checks the success is not in Base UI's urgent alert region. "No longer exists" has a neutral icon. `min-w-64` was dropped: a fixed table ignores it, and the 47.5 rem threshold is what keeps Title wide (said in a comment).

## Workflow follow-up

- `requesting-code-review` on the change's commits.
- `openspec-archive-change`, so the spec deltas merge with the code.
- `finishing-a-development-branch`.
