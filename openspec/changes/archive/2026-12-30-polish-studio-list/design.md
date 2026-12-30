# Design

## Context

- `studio/src/app/post-list.tsx` is the list's one client component. It owns the optimistic rows, the busy set, the Delete dialog and `Feedback`. `Feedback` is a sticky block above the table: a 2 px busy bar, then the message, whose height changes the page when it appears or goes.
- Publish and Unpublish call `run()` straight from the menu. Delete first opens the shadcn `AlertDialog` (Base UI), with Cancel focused, and `finalFocus` sends focus back to the row's menu button on Cancel.
- The table (`components/ui/table.tsx`, shadcn) is `table-fixed`. Status is 120 px, the three dates 112 px each, the menu 48 px, and Title takes the rest. Table and compact rows switch on the `lg` breakpoint (1024 px of window), and so does the phone's sort button. The header cells have the `bg-muted` band with 10 px rounded ends, and rows have hairline dividers with `hover:bg-muted` on the row.
- Preflight sets `border-collapse: collapse` on tables, and collapsed cells can't have rounded corners.
- Base UI 1.10.0 (installed) has Toast: a provider, `useToastManager().add({ id, title, type, timeout, priority })`, a viewport region that F6 reaches, pause on hover, focus and window blur, swipe to dismiss, a limit (default 3) whose older toasts become `data-limited` and inert, and upsert by `id`. In 1.10.0 `add()` with an existing id updates that toast in place: it keeps its place in the stack and its `limited` state (`toast/store.js`, `addToast`). High-priority toasts are also copied into a visually hidden `role="alert"` region of the viewport, limited ones included (`ToastViewport.js`). Paused timers resume with the time they had left.
- The search form has had `role="search"` since #35, so it already is a search landmark.
- The studio's e2e runs against the prebuilt `.next`, with the fake API in `e2e/fake-api.ts`. The colour tests run over the four setups in `e2e/theme-setups.ts`.

## Shape brief (Impeccable)

1. **Job and audience:** the owner, alone, on a laptop and later a phone, acting on a post from the list and then going on to the next one. Operate mode: the polish should make the list calmer and harder to misuse. It must not look new.
2. **Outcome:** a result is seen without the list moving. A change the public will see is never one slip away. And the list stays readable at any text size.
3. **Direction:** stays inside the studio's world (slate light, zinc dark, one orange accent, shadcn on Base UI). Nothing new is invented. These are the patterns the owner already knows from Linear and Vercel: muted header labels over a hairline, hovered rows with a rounded fill, small toasts in a corner. The mockups are `mockups/*.png` (source `mockups/list.html`, rendered by `mockups/shoot.mjs`).
4. **Scope:** the post list page only. There are no new controls except the toast and the second dialog's text.
5. **States:**
   - A toast can be a success (5 s), a failure (stays), or one replaced by a later result for the same post. At most three show at once.
   - A dialog asks about Publish, Unpublish or Delete.
   - The list can be at default text or at 200% text, on a laptop or a phone, with a fine or a coarse pointer.
6. **Layout and feedback:**
   - **Toasts:** bottom right on a laptop, 22 rem wide (`min(22rem, 100vw − 2rem)`), 24 px from the edges, the newest at the bottom. On a phone they run along the bottom with 16 px margins, 16 px plus the safe-area inset above the bottom, with a 44 by 44 px Dismiss button. Each has an icon (a tick in the published green, or an alert in the destructive colour), the text, and a Dismiss button. The surface is the popover colour with the hairline ring and a soft shadow.
   - **Table:** the header is muted 13 px labels over the hairline, with the sorted one in the text colour and semibold. There's 6 px of air under the header. Rows have no dividers. A hovered row, or the row whose menu is open, takes `bg-muted` with 10 px rounded ends. The rejected variant, `mockups/laptop-light-dividers.png`, keeps the dividers and hides the two around the hovered row: fussier, and further from the "few frames" brief. Every other mockup shows the chosen one.
   - **Dialogs:** the existing AlertDialog, Cancel focused. On a phone the buttons stack at 44 px with the action on top, as Delete does today.
   - **200% text:** the compact rows replace the table on a laptop, the phone tabs scroll in their row, and the sort button wraps under the search (`mockups/zoom-*.png`).
7. **Constraints:**
   - Toasts never take focus: focus rules stay as in "Row actions show progress and keep focus".
   - Reduced motion: the global rule already removes the toast's enter and leave motion.
   - No new dependency.

## Goals / Non-Goals

**Goals:** nothing on the page moves when a result arrives; Publish and Unpublish need a deliberate second step; no content is lost at 200% text; every change is guarded by a test proven able to fail.

**Non-Goals:** a toast system for other pages, undo, and the Date column (proposal, Out of scope).

## Decisions

### 1. Base UI Toast, not a reserved message slot or Sonner

- **Chosen:** Base UI's Toast, wrapped in a new `components/ui/toast.tsx` (provider, viewport and one toast part, styled with the studio's tokens). Base UI is already installed and is what the shadcn components here sit on. It brings the live region, the pause rules, the limit and swipe without code of ours.
- **Alternative: keep the message under the toolbar, with space reserved for it.** The table wouldn't move, but a blank band would sit there most of the time, and a long error would still need more room.
- **Alternative: Sonner** (what shadcn's own "toast" uses). It's a new dependency for the same result.
- **Where the provider lives:** `PostList`, always mounted on the list page (since d86a3b9), renders `<Toast.Provider limit={3}>` around a new inner `PostListContent` and the viewport. `PostListContent` holds what `PostList` holds today (the rows, `run()`, the dialog) and calls `useToastManager()`, which only works below the provider. The alternative, a module-level `createToastManager()` passed to the provider, would let `run()` call it without the split, but it's state shared by every request on the server, which a per-page component avoids. The list is the only page with actions. When a second page gets them, the provider moves up to the layout.
- **One toast per post, always the newest:** a same-id `add()` updates in place, so it would leave a replaced result in its old stack position, and hidden when it had been limited. Instead `PostListContent` keeps a map from post id to that post's current toast id. A new result closes the old toast (`close(oldId)`) and adds a new one with a fresh id, so it goes to the top of the store's list, which the viewport shows at the bottom. A toast's `onRemove` deletes its map entry if it is still the current one.
- **Timeouts and announcements:** a success has a 5,000 ms timeout and `priority: 'low'` (polite). A failure has timeout 0 and `priority: 'high'` (assertive). The text is the same as today's. Base UI's own regions do the announcing; we add no live region of our own.
- **Limited toasts:** the oldest visible toast past three is hidden (`data-limited:hidden`) and inert, as Base UI marks it. Its entry in Base UI's hidden alert region stays, so an urgent failure is still announced once, which is what an urgent message should do.
- **Safe area:** the phone viewport's bottom is `calc(1rem + var(--toast-safe-bottom))`, with `--toast-safe-bottom: env(safe-area-inset-bottom, 0px)` in `globals.css`. Headless Chromium has no inset, so the test sets the property to 34 px and expects 50 px. The studio doesn't set `viewport-fit=cover`, so on a phone today the inset is 0 and the browser itself keeps the page clear of the home indicator. The property keeps the toast correct if the studio opts in later (with the bottom navigation bar), and this change doesn't add the opt-in.
- **What goes:** `Feedback`, `unlessError` and the message state. The 2 px busy bar stays at the top, sticky, as today. It never moves the layout, because its height is always there.

### 2. One confirmation dialog for three actions

- **One dialog:** the Delete dialog becomes one dialog whose state is `{ row, action }`, with text per action (spec "Publish and unpublish ask first"). The menu's and the sheet's Publish and Unpublish items open it, as Delete already does. Confirming calls the same `run()` with the same optimistic change and focus target as today, so the optimistic update starts only after confirming.
- **Focused button:** Cancel, in all three dialogs. A confirmation whose action is focused gets accepted out of habit: Enter, Enter. NN/g's "Confirmation Dialogs Can Prevent User Errors" advises against a default on the affirmative choice for this reason. Publishing changes what the public sees, which is why it asks at all, so it gets the same protection as Delete. One rule for the three dialogs is also simpler.
- **Copy:** each dialog says what changes for the public site, and the button repeats the verb. Neither says "Are you sure", which NN/g notes people stop reading.
- **Button colours:** the Publish and Unpublish buttons use the default (orange) button, and Delete keeps the destructive one.

### 3. Header and hovered rows

- The table becomes `border-separate border-spacing-0`, so cells can round.
- The header cells lose `bg-muted` and the rounded ends. `thead` gets a bottom hairline. A 6 px spacer row comes before the first body row (a `tbody::before` table row), so a hovered first row stays clear of the hairline.
- Rows lose their `border-b`. The fill moves from the row to its cells, `group-hover` on the row with `has-aria-expanded` for an open menu, and the first and last cells get `rounded-l-tile` and `rounded-r-tile`.
- The tag links are text links in the muted colour, so they need no change on the fill. The ones in `mockups/list.html` match them.

### 4. Switch by the list's width (container query)

- **The container:** `PageMain` becomes a named container (`@container/main`). The table shows when both hold: the window is at least 1024 px (`lg`, as today) and the column is at least 47.5 rem (`@min-[47.5rem]/main`: Title 16 + Status 7.5 + three dates of 7 + menu 3 rem). Otherwise the compact rows and the sort button show. Stacked, that is `lg:@min-[47.5rem]/main:block`.
- **Why rem:** container-query lengths in rem follow the root font size, so at 200% text the threshold doubles to 1,520 px and the 1024 px laptop gets the compact rows.
- **What doesn't move:** at default text the switch sits where it does today. The content column at 1024 px is 852 px (1024 − 76 rail − 96 padding), more than the 760 px the table needs. Below 1024 px the compact rows stay because of `lg`, even where the column would fit the table (a 1000 px window has a 968 px column), so phones and portrait tablets keep the layout made for them and the existing 1023 px tests stay valid.
- **Title width:** the Title `th` gets `min-w-64` (16 rem) as a guard, and the threshold makes sure the table never needs to squeeze below it.
- **Row menus:** the `RowMenu` dropdown lives in the table and the `RowSheet` in the compact rows, so the menu follows the switch with no code. A laptop at 200% text gets the bottom sheet (spec "Row menu").
- **What stays on the window's width:** the rail, the status panel (`xl`), the toast position and the toolbar's styles keep their breakpoints. Only the content that has to fit the column switches by the column.
- **Alternative: keep the `lg` breakpoint and give Title a minimum width only.** At 200% text the table would then scroll sideways inside its container: no loss, but a table you scroll sideways is worse than the compact rows built for narrow space.

### 5. Larger text on a phone

The status tabs' list gets `overflow-x-auto` with its scrollbar hidden, and the tabs don't shrink (`shrink-0`, `whitespace-nowrap`), so a cut-off tab shows there is more. The toolbar's inner row wraps (`flex-wrap`), with the search at `basis-48 grow` (12 rem), so the sort button moves under it instead of squeezing it. The laptop search stays `w-88` but gets `max-w-full`.

### 6. Audit P3s

- **Search landmark:** no change, as the form is already `role="search"`. A native `<search>` element would be equal, not better.
- **Touch targets:** `pointer-coarse:` sizes, as the Theme menu already uses them:
  - status panel links `min-h-11`;
  - the search field `h-11`;
  - Remove tag `size-11`;
  - the sort header links `min-h-11` (the header grows to 44 px);
  - row menu buttons `size-11` (rows are 68 px, so they fit).

  Table tag links and the "+N" button stay 24 px tall (proposal, Out of scope).
- **Named sizes in `@theme`:**
  - `--text-meta: 0.8125rem` replaces `text-[0.8125rem]` (×5) and the sheet's `text-[0.84375rem]` (13.5 px, which merges into 13 px);
  - `--text-control: 0.9375rem` (×2);
  - `--text-sheet-title: 1.0625rem` (×2);
  - `--text-page-title: 1.75rem` for the phone's `h1`, with the laptop's `text-[1.875rem]` becoming Tailwind's `text-3xl`, which is the same size;
  - `--radius-tile: 0.625rem` replaces `rounded-[10px]`, and `--radius-sheet: 1.125rem` replaces `rounded-t-[18px]`.

  The vendored `components/ui/button.tsx` keeps shadcn's own `text-[0.8rem]`, as the components stay as shadcn ships them.

### 7. Tests

- **Toasts:**
  - `page.clock.install()` before load, then `clock.fastForward()` for the 5 s, 8 s and 10 s scenarios, so no test waits in real time.
  - Pause: hover, or F6 into the toasts, as a success appears; 8 s; leave; the toast is there at 4.9 s and gone at 5 s. A mutation that drops the pause, and one that restarts the timer from zero, must each fail one of these.
  - Announcements are checked through the toast's live region attributes (polite for success, assertive for failure).
  - Limit and newest: four failures, then a successful retry of the first post. The success is visible and last in the viewport, and the hidden toast is `data-limited`, not visible, and `inert`.
  - The phone Dismiss button is measured at 44 by 44 px, and the safe-area property is overridden to 34 px.
  - One short recording (the `browser-recording` workflow) of menu, confirmation, action and toast, with the hover pause, for the review: a screenshot can't show that sequence.
  - "The list doesn't move" compares the header's `boundingBox()` before the action, with the toast shown, and after it goes.
  - The replaced-failure scenario uses the fake API's per-request answers from `e2e/fake-api.ts`.
- **Dialog:** the existing Delete dialog tests are the model. Each Publish and Unpublish test now confirms in the dialog, and new tests cover the titles, Cancel being focused, Cancel and Escape, and that no API request is sent before confirming.
- **Header and hover:** computed styles in the four theme setups: a transparent header background, the hairline `border-bottom`, the hovered cells' background and corner radii, and the gap measured between the header's bottom and the first row's fill.
- **200% text:** an injected `html { font-size: 200% }` (`page.addStyleTag`) before measuring. Media queries don't move with it, which is the harder case and what the audit measured: the 1024 px layout with its rail and twice the text. The checks are no sideways scroll (`scrollWidth ≤ clientWidth`), every title's box non-empty, and the tab row's `scrollWidth > clientWidth` with Published reachable by scrolling it.
- **Container threshold:** at default text a window of 1024 px or more always has room (an 852 px column at least), so the threshold is tested at 125% text (a 20 px rem). The rail and padding are in rem too, so the column is the window less 10.75 rem: 949 px at a 1164 px window (compact rows) and 950 px at 1165 px (the table, exactly 47.5 rem), the first rejected and the first accepted width. The test measures `main`'s content width and sizes the window from it rather than trusting this arithmetic, because a vertical scrollbar can take room.
- **Coarse pointer:** `hasTouch: true` contexts measure the controls at 1280 px. The same test with a mouse checks the compact sizes.
- **`menu.test.ts`:** `await expect(sheet.getByRole('link')).toHaveCount(n)` and the same for buttons before `all()`, and `reducedMotion: 'reduce'` for the describe block.
- **Order:** every e2e run, mutation checks included, starts with `npm run build -w studio` and frees ports 4020 and 3200-3203.

## Risks / Trade-offs

- [A failure toast at the bottom of a phone covers the last row's menu button until dismissed] → Its Dismiss button is 44 px and in thumb reach, and a swipe dismisses it too. The list's 40 px bottom padding leaves most of the row visible.
- [At 200% text the current status tab can be scrolled out of view] → It only happens when Published is current at 200% text on a phone, and the row scrolls. Scrolling it into view needs script in a server component, so it's left out.
- [The 16 rem Title and the 47.5 rem threshold must agree with the column widths] → The threshold test measures both sides of the switch, so a column widened later fails it.
- [Publish now takes two steps] → It's the trade the owner asked for. From the keyboard it's Tab, then Enter, on top of opening the menu.
- [Merging 13.5 px into 13 px in the sheet] → A half-pixel change on one line of the phone sheet, which the screenshots will show.

## Migration Plan

No migration or data change. Rollback is reverting the change.
