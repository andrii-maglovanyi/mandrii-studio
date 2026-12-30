# Usability review: Posts list and date column

I looked at every screenshot except `375-light-200.png`, which wasn't in what I was given. The 1024 text-at-200% view was fine. The sort and tag controls stack neatly and nothing overlaps.

## 1. The Date column (laptop)

- **Plans, "Updated 2 hours ago" (Draft):** I read this as the last time I edited it. That is clear.
- **Hello, "3 days ago" (Published):** I'd guess this is when it went live, because it has no "Updated" in front. Nothing says so, though. Another screenshot shows "1 Dec 2026" for the same post, so I can't tell whether this is a publish date or an edit date.
- **Why some say "Updated" and others don't:** I worked it out by comparing rows. Drafts show the last edit and published posts show a bare date. No header, tooltip or legend explains it.
- **Misreading:**
  - I could easily read a published post's bare date as its last edit. I'd then think I hadn't touched it since, when I might have edited it yesterday.
  - I'd be unlikely to read a draft's date as a publication date, because "Updated" is spelled out.
- **Mixed formats:** The column mixes "just now", "3 days ago" and "1 Dec 2026". That's fine for scanning, but the exact date and time aren't visible on the row.

## 2. Changing the order

- **Laptop:** I'd click the "Title" or "Date" header. The active column is bold with an orange arrow, and the other column has a faint up/down icon. That tells me which column drives the order.
- **Laptop, direction:** I can't tell what the arrow means. Date shows a down arrow, and I assume that means newest first. Title shows an up arrow when sorted, and I assume that means A to Z. Down meaning newest and up meaning A to Z feels inconsistent. I'd have to click to find out how to get oldest first or Z to A.
- **Phone:** The "Date ↓" button opens a "Sort by" sheet with four plain options: "Date, newest first", "Date, oldest first", "Title, A to Z" and "Title, Z to A". A tick marks the current choice. This is very clear.
- **Phone, before opening the sheet:** The button only says "Date ↓", so I can't see "newest first" until I tap it.

## 3. A phone row, read aloud

- "Plans, Draft · Updated 2 hours ago" means a draft I last edited two hours ago.
- "Hello, Published · 3 days ago" means a published post. I'd assume it went live three days ago, but it doesn't say so.

## 4. The phone post menu

The example is "Week notes 51", which is a Draft.

- **"First published 14 Dec 2026, 08:30":** the first time the post went live.
- **"Updated 21 Dec 2026, 10:12":** the last edit.
- **What it tells me:** The post is currently a draft but was published before. I'd conclude it was taken offline, though nothing says that.
- **Why it's confusing:** A draft with a "First published" date reads as contradictory at first glance.
- **What works:** Exact dates and times are useful, and they answer my doubts from section 1.

## 5. Problems

| # | Rating | Problem | Fix |
|---|---|---|---|
| 1 | P1 | A published post's bare date is ambiguous. It could be the publish date or the last edit. | Prefix it, e.g. "Published 3 days ago". Add a tooltip with the exact date and time. |
| 2 | P1 | Laptop sort arrows don't say which direction is which. There is no way to see "newest first" or "A to Z". | Add a tooltip or visible label such as "Newest first". Use one arrow convention across both columns. |
| 3 | P2 | A draft that was published before looks contradictory in the menu. | Label it "Was published 14 Dec, now a draft", or show an "Unpublished" hint on the row. |
| 4 | P2 | Untitled posts show an italic date as their title, e.g. "27 December 2026 sea-walk". It sits next to the Date column and looks like a date. One of them, "5 January 2027", is in the future. | Show "Untitled" plus the slug. |
| 5 | P2 | The tab counts (42 / 7 / 35) don't change when a tag filter is active. Only 3 rows show under "All 42". | Show the filtered count, or label the counts as totals. |
| 6 | P2 | The phone post menu offers only Publish and Delete. I see no Edit or Open action. | Add an Edit or Open action, or confirm that tapping the row opens the post. |
| 7 | P3 | On the phone, the tag chip floats at the right, beside the search box and above the sort button. The layout looks unbalanced. | Put the chip on its own row, as it appears at 1024px and 200% text. |
| 8 | P3 | In the title-sorted laptop view, the "Zebra" row has no tags and sits with uneven spacing against the other rows. | Use a fixed row height. |
| 9 | P3 | The phone sort button shows only "Date ↓". | Show "Newest first" on the button. |
| 10 | P3 | In the phone post menu, the tag "Notes" is underlined with no label. It looks like a link. | Add a "Tags" label. |