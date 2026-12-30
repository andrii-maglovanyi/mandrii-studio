# New-user usability review (task 5.2)

An isolated reviewer with no design notes, specs or code saw only the screenshots in this folder; its report is `usability-review.md`. Triage:

| # | Reviewer's rating | Finding | Decision |
|---|---|---|---|
| 1 | P1 | A published post's bare date ("3 days ago") could be read as its last edit | Not changed: the owner's 2026-12-29 rule is no label on a laptop because the Status column says Published; the exact time shows on hover, which screenshots can't show. The owner ruled on 2026-12-30: keep it. |
| 2 | P1 | Header sort arrows don't say which direction they mean | Not from this change (the headers predate it; `aria-sort` is set, arrows follow asc/desc). P3 in `docs/backlog.md`. |
| 3 | P2 | A draft with "First published" reads as contradictory | Not changed: the owner chose "First published" for once-published drafts (explore, 2026-12-30), and ruled again on 2026-12-30 after this review: keep it. |
| 4 | P2 | Untitled posts' date titles look like dates | Existing rule ("Untitled posts stand out"); the future date is test data. |
| 5 | P2 | Status counts ignore the tag | Test-data artefact: the fake API's counts are fixed; the real API's follow the tag. |
| 6 | P2 | No Edit action | Arrives with the editor (backlog). |
| 7 | P3 | Phone tag chip floats beside the search field | Fixed in task 6.1 at the owner's request: the chip has its own row. |
| 8-10 | P3 | Untagged row spacing, short sort button label, sheet tag label | By design: untagged titles centre on the row; the button's accessible name is the full sort; sheet tags are links. |

Answers to the review's questions, in short: the phone sort sheet was "very clear"; "Draft · Updated 2 hours ago" read correctly; drafts' dates were never misread as publications.
