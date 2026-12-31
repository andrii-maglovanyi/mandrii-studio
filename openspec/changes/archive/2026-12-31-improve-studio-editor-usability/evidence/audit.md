# Impeccable audit: studio editor usability fixes (task 8.2)

Pages: `/posts/new` and `/posts/{id}` for Plans (draft), Hello (published) and the untitled draft. States: unsaved, saved, published, a slug problem found before the dialog, "Not published" after a taken slug, the Details sheet, a refused sixth tag. Widths 1280, 1024, 390, 375 and 320 px, light and dark, and 375 px at 200% text. Run against the production build (`next build`, `next start` on 127.0.0.1:3203) with the e2e fake API on 4020. Compared with `../mockups/`.

## Audit health score

| # | Dimension | Score | Key finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 4 | -- (hints and problems in the description, polite live problems, 44 px status-row action, 5.18:1) |
| 2 | Performance | 4 | -- (no new dependency; one more local GET after Unpublish) |
| 3 | Theming | 3 | Dark Details sheet: tag chips have no visible fill (P3, existed before this change) |
| 4 | Responsive design | 3 | 320 px: toolbar buttons are 38 px wide (P3, recorded in the spec) |
| 5 | Implementation integrity | 4 | -- |
| **Total** | | **18/20** | **Excellent** |

## Implementation integrity verdict

Pass. The changes stay in the incumbent studio world: the same tokens, Base UI dialog and sheet, the existing Button. The detector found nothing, in the source or in the rendered pages. The pages match the mockups chosen in explore: Save last in the laptop header (`headers-light.png`, option A), the phone status row (`phone-status-light.png`, `phone-status-published-dark.png`, `phone-saved-light.png`, `phone-320-light.png`, `phone-zoom-light.png`), the check before the dialog (`precheck-light.png`) and the "Not published" toast (`not-published-light.png`). One intended difference: the toast's text is the shorter specified "Not published: fix the slug, then publish."

## Executive summary

- Score: 18/20 (Excellent).
- Issues: P0 0, P1 0, P2 0, P3 2. No fixes were needed in this change; both P3s are in `docs/backlog.md`.
- Recommended next step: the zero-context usability review (task 8.3).

## Detector

- Source: `impeccable detect --json` over the changed components (`editor-header.tsx`, `editor.tsx`, `field-problem.tsx`, `post-details.tsx`, `post-preview.tsx`, `tags-field.tsx`) and `globals.css` returned `[]`.
- Rendered: `/posts/new` and posts `…0001`, `…0002` and `…0005` at 1280x800, 1024x768, 390x844 and 320x700 returned 0 findings each (16 scans).
- Element measures at 390x844: the status row's Publish is 95.9 by 44 px, contrast 5.18:1 (`#c2410c` on white, 14 px semibold), with a 2 px `#c2410c` focus outline; Details is 76.4 by 44 px, 14.63:1, the same focus outline.

## Findings

### [P3] Tag chips in the dark Details sheet have no visible fill

- Location: `studio/src/editor/tags-field.tsx` (`bg-muted` chips) inside the sheet (`bg-popover`).
- Category: Theming.
- Impact: in dark, `--color-muted` and the sheet's surface are both `#27272a`, so chips read as loose text with ×. Names and remove buttons are still clear. The archived add-studio-post-editor evidence (`editor-375-details-dark.png`) shows the same, so it is not from this change.
- Recommendation: give chips in the sheet a fill one step lighter than the surface in dark (for example the border colour), or a hairline.
- Suggested command: `$impeccable colorize`.

### [P3] 320 px toolbar buttons are 38 px wide

- Location: `studio/src/editor/editor.tsx`, the phone toolbar row (`grid-cols-8`).
- Category: Responsive.
- Impact: below 352 px, eight 44 px buttons don't fit, so each is 38 by 44 px. That is above WCAG 2.5.8's 24 px and is what the spec now states ("Editor on a phone").
- Recommendation: a scrolling or two-row toolbar if 320 px phones matter.
- Suggested command: `$impeccable adapt`.

## Patterns and systemic issues

None new. The two P3s are one-offs.

## Positive findings

- Save keeps its place: its right edge is the same before and after Publish and Unpublish (e2e), and the orange marks the main action in each state.
- The phone status row puts the action next to the state it changes, wraps under the note at 200% text and keeps 44 px targets at 320 px (`phone-375-200-light.png`, `phone-320-light.png`).
- A disabled filled Save looks inactive (muted fill and text) in light and dark, so "Unsaved changes" never sits beside a Save that looks pressable.
- Problems are described after the field's hint and announced from live regions that are already on the page; no `role="alert"` interrupts.
- Publish says what it can't do before asking (`laptop-1280-precheck-light.png`) or right after (`laptop-1280-not-published-light.png`), with focus on the field.

## Recommended actions

1. **[P3] `$impeccable colorize`**: chip fill in the dark Details sheet.
2. **[P3] `$impeccable adapt`**: a 44 px toolbar at 320 px, if needed.
3. `$impeccable polish` after either.

## Screenshots

`laptop-1280-draft-light.png`, `laptop-1280-published-light.png`, `laptop-1280-published-dark.png`, `laptop-1280-precheck-light.png`, `laptop-1280-not-published-light.png`, `phone-375-light.png`, `phone-375-dark.png`, `phone-375-published-dark.png`, `phone-375-200-light.png`, `phone-320-light.png`, `phone-375-details-light.png`, `phone-375-tag-refused-dark.png`, `slug-hint-1280-light.png`, `slug-hint-1024-light.png`.
