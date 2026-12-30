# Impeccable audit: studio post editor (task 10.1)

Pages: `/posts/new`, `/posts/{id}` (draft, published, Preview, Details sheet, leave dialog, field problems) and `/` (New post, title links). Widths 1280, 1024 and 375 px, light and dark, and 200% text. Run against the production build (`next build`, `next start`) with the e2e fake API. Compared with `../mockups/`.

## Audit health score

| # | Dimension | Score | Key finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 3 | At 200% text on a phone, Save was pushed off screen (P1, fixed). |
| 2 | Performance | 4 | -- (the editor's JavaScript is measured in task 7.3) |
| 3 | Theming | 4 | -- (tokens only; light and dark checked on every page) |
| 4 | Responsive design | 3 | At 1024 px and 200% text, the formatting toolbar wrapped to two rows (P1, fixed). |
| 5 | Implementation integrity | 4 | -- |
| **Total** | | **18/20** | **Excellent** (after the two fixes) |

Before the fixes, Accessibility and Responsive design would score 2 each (16/20, Good).

## Implementation integrity verdict

Pass. The editor uses the studio's existing tokens, Base UI parts (Tabs, Toolbar, Dialog, Sheet) and the shared `@mandrii/post-markdown` renderer, so the preview is the site's own output. The source detector found nothing, and the rendered detector found one advisory (P3 below). The pages match the mockups. Two intended differences: the phone toolbar has its own row, and the status shows in words under the phone header.

## Executive summary

- Score: 18/20 after the fixes.
- Issues: P0 0, P1 2 (both fixed in this change), P2 0, P3 2 (in `docs/backlog.md`). The usability review (10.2) later raised the Unpublish-before-Save P3 to P2 in the backlog.
- Fixed: at 200% text, the phone header now wraps and keeps Posts, Details and Save on screen. The laptop toolbar's separator no longer forces the phone toolbar onto a second row. The sticky rows now stay under the header at any header height.

## Detector

- Source: `impeccable detect --json` over the changed `studio/src` files and `globals.css` returned `[]`.
- Rendered: `/`, `/posts/new` and posts `…0001`, `…0002` and `…0005`, at 1280x800, 1024x768 and 390x844, returned 0 findings, except one advisory "straggler" on `/posts/new` at 1280 and 1024 (P3 below).

## Findings

### [P1, fixed] Save off screen at 200% text on a phone

- Location: `studio/src/editor/editor-header.tsx`, the header row.
- Category: Accessibility.
- Impact: at 375 px with text at 200%, the header row didn't wrap, so Save was only 25% visible (`toBeInViewport` ratio 0.248), and the phone's main action couldn't be reached.
- WCAG: 1.4.4 Resize Text, 1.4.10 Reflow.
- Fix: the row has `flex-wrap` and `min-h-13`, and the phone controls have `ml-auto`, so Details and Save move to a second line. The status line wraps too. The rows that stay under the header (the toolbar, and on a laptop the tabs row) read the header's measured height (`--editor-header`, from a `ResizeObserver` in `editor.tsx`), so they don't slide under a taller header.
- Test: `e2e/editor-layout.test.ts`, "at 200% text … at 375 px the header keeps Posts, Details and Save on screen". It was red before the fix, and red again with `flex-wrap` removed.
- Screenshot: `editor-375-200-light.png`.

### [P1, fixed] Formatting toolbar on two rows at 1024 px and 200% text

- Location: `studio/src/editor/markdown-toolbar.tsx`.
- Category: Responsive design.
- Impact: at 1024 px with 200% text, the editor is one column and uses the phone toolbar (eight equal 44 px buttons). The laptop row's separator was hidden only below Tailwind's `lg` (1024 px), so here it took a grid cell and pushed the last tool onto a second row.
- WCAG: 1.4.10 Reflow (layout quality rather than a strict failure).
- Fix: the separator renders only when the toolbar is given `separated`, as the laptop row is.
- Test: "at 200% text … at 1024 px the tool buttons share one row and the row stays under the header". It was red before the fix, and red again with the separator always shown.
- Screenshot: `editor-1024-200-light.png`.

### [P3] The new post's slug hint leaves one word on its last line

- Location: the slug hint built in `studio/src/editor/editor.tsx` (line 106), shown in the details column on `/posts/new` at 1280 and 1024 px.
- Category: Implementation integrity (typography).
- Impact: the hint's last word sits alone on its last line. It is cosmetic.
- Recommendation: `text-wrap: pretty` (Tailwind `text-pretty`) on the field hints. Suggested command: `$impeccable typeset`.
- Backlog.

### [P3] A published post's header shows the outline Unpublish before the filled Save

- Location: `studio/src/editor/editor-header.tsx`, the laptop actions; `editor-1280-published-light.png`.
- Category: Implementation integrity (hierarchy).
- Impact: none found. Save is still the filled, primary action, and it is last, where the eye ends. Worth a look in a later critique.
- Backlog.

## Patterns

- Fixed heights (`h-13`, `h-7`) and fixed sticky offsets (`calc(5rem+1px)`) were the cause of both P1s. Rows that hold text now use `min-h-*` and wrap, and the sticky offsets come from the measured header.

## Positive findings

- Touch targets are at least 44 px on a phone, including the eight toolbar buttons.
- Focus rings are painted on all four sides (existing focus-ring tests).
- Light and dark use only theme tokens. Draft and published colours pass contrast in both themes (`e2e/colours.ts`).
- The preview's spacing equals the site's, because it is the same renderer.
- No page scrolls sideways at any of the checked widths or text sizes.

## Screenshots

`list-1280-light`, `list-375-light`, `editor-1280-{light,dark,published-light,preview-light,preview-dark,new-light,leave-dark,problems-light}`, `editor-1024-light`, `editor-375-{light,dark,details-light,details-dark}`, `editor-1024-200-light`, `editor-375-200-light` (all `.png`). The two 200% shots were retaken after the fixes.
