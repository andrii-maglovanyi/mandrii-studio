# Proposal

## Why

The studio post list works, but a few rough edges make it feel less settled than it should. A row action's message is inserted under the toolbar, so the table jumps when it appears and again when it goes. The table header is a filled band that merges with a hovered row. Publish and Unpublish change what the public sees with one click, while only Delete asks first. And the Impeccable audit of 2026-12-29 (15/20) found that at 200% text the laptop table hides every title (WCAG 1.4.4) and the phone page scrolls sideways. This is the "Studio list polish" item in `docs/backlog.md`, the next change after add-studio-theme-toggle.

## What Changes

- **Row action results show as toasts.** Each result is a small toast at the bottom right of a laptop window or along the bottom edge of a phone (`mockups/laptop-light.png`, `mockups/phone-light.png`), above a phone's safe area. It's announced to screen readers, never takes focus, pauses while hovered or focused, and nothing in the page moves. A success goes after five seconds. An error stays until it is dismissed, or until a later result for the same post replaces it. This replaces the message under the toolbar.
- **The table header loses its band.** The column labels are muted text over one hairline. A hovered row gets the fill with rounded ends, with a small gap under the header so the two never merge (`mockups/laptop-light.png`). The rows lose their dividers, as in Linear's lists (the rejected variant with dividers is `mockups/laptop-light-dividers.png`). The phone rows keep theirs.
- **Publish and Unpublish ask first.** Each opens a dialog that names the post and says what changes: `Publish "Plans"?` with "It will appear on the public site.", or `Unpublish "Hello"?` with "It will leave the public site. You can publish it again later." The confirm button is labelled with the action, Cancel is focused as in the Delete dialog, and the row changes only after confirming (`mockups/dialog-light.png`, `mockups/dialog-dark.png`).
- **The list adapts to its own width, not the window's.** It switches from the table to the compact rows when its content column is too narrow for the table, measured in text units (a container query). Larger text therefore gets the compact rows instead of a squeezed table (`mockups/zoom-laptop-light.png`). The Title column gets a minimum width. The sort button follows the same switch as the table.
- **Larger text doesn't push the phone page sideways.** The status tabs scroll inside their own row, and the toolbar wraps, so the sort button goes under the search (`mockups/zoom-phone-light.png`).
- **44 px targets on touch screens from 1024 px.** On a coarse pointer, the status panel links, the search field, the Remove tag control, the sort headers and the row menu buttons are at least 44 px tall (44 by 44 px for the icon buttons).
- **Named sizes.** The studio's off-scale text sizes and radii get names in the theme (`@theme`), and the components use those names.
- **A test fix.** `studio/e2e/menu.test.ts` waits for the sheet's expected number of targets before measuring them, and runs with reduced motion.

## Out of scope

- The Date column (one date instead of Updated, Created and Published) and the API's Date sort. They are their own change, `add-studio-date-column`, next in `docs/backlog.md`, with the rules settled on 2026-12-29.
- Undo in a toast. Undoing a delete would need the API to keep deleted posts.
- Toasts anywhere but the post list. The list is the only page with actions today.
- The audit's P3 about the search landmark. The search form has been a search landmark (`role="search"`) since the post list upgrade (#35); the audit misread it, so nothing changes (design.md §6).
- Tag links and the "+N" button in the table stay 24 px tall on touch screens (WCAG 2.5.8's minimum). 44 px would break the rows' single height.
- Colours, fonts, the rail, the status panel's layout and the phone's bottom sheet stay as they are.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `studio-site`:
  - "Row action feedback" changes from a message under the toolbar to toasts.
  - "Publish and unpublish from the list" now confirms first.
  - "Table on a laptop, stacked rows on a phone" and "Status filter and sort" switch by the list's width and keep titles visible.
  - New requirements: confirming Publish and Unpublish, the table header and hovered rows, the list at 200% text, and touch targets from 1024 px.

## Impact

- `studio/src/app/post-list.tsx`: the toasts replace `Feedback`, the Publish and Unpublish dialog joins the Delete dialog, and the table's header, rows and switch change.
- New `studio/src/components/ui/toast.tsx`: a thin wrapper around Base UI's Toast, styled like the other `ui` components. Base UI (`@base-ui/react` 1.10.0) is already installed, so there are no new dependencies.
- `studio/src/app/page.tsx`, `status-nav.tsx`, `search-field.tsx`, `sort-sheet.tsx`, `page-title.tsx`, `rail.tsx`, `row-menu.tsx`, `tag-links.tsx`, `theme-menu.tsx` and `globals.css`: the container, tab scrolling, toolbar wrapping, touch sizes and named sizes.
- e2e: `messages.test.ts`, `publish.test.ts`, `delete.test.ts`, `table.test.ts`, `layout.test.ts`, `phone.test.ts`, `styles.test.ts` and `menu.test.ts` change, plus new tests for 200% text and coarse pointers.
- `studio/README.md` and `docs/backlog.md`.
- The API is unchanged.
