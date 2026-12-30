# Impeccable audit, add-studio-date-column (task 5.1)

Scope: `/` after the change, at 1280, 1024 and 375 px, light and dark, and 200% text (screenshots in this folder).

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | 4 | Dates keep the exact London time in their accessible text; `aria-sort` on the sorted header; phone sort choices and sheet actions 44 px+ (e2e). |
| 2 | Performance | 4 | One fewer column of `<time>` elements per row; no new client code. |
| 3 | Theming | 4 | No new colours; theme tokens only (light and dark screenshots). |
| 4 | Responsive | 4 | Table threshold 38 rem, boundary tested at 150% text; the longest date fits uncut; 200% text shows compact rows at 1024 and 375 px with no sideways scroll. |
| 5 | Implementation integrity | 4 | Detector: 0 findings on the changed UI files (`post-list.tsx`, `row-menu.tsx`, `sort-sheet.tsx`, `search-field.tsx`) and on 9 rendered scans (1280x800, 1024x768, 390x844; `?tag=recent`, `?tag=untitled`, `?tag=rows`). |
| | **Total** | **20/20** | Excellent |

P0 0, P1 0, P2 0, P3 0 from the audit itself. The usability review's findings are triaged in `usability.md`; one P3 went to `docs/backlog.md` (the chip one was fixed in task 6.1). After task 6.1 the screenshots were retaken and the detector run on the changed files again: 0 findings.

After tasks 6.2 and 6.3 (2026-12-30): the detector found 0 findings on the changed files and on 6 rendered scans (1280x800, 1024x768 and 390x844; `?tag=recent` and a 35-character tag). The full re-review's finding, the toolbar at 200% text with a long tag, is fixed and tested; screenshots `*-long-tag.png` show it at default and 200% text. Score unchanged: 20/20.
