# Design

## Context

See proposal.md for why. The current list is in `studio/src/app/page.tsx`, `post-row.tsx` and `list-form.tsx`. `studio/src/list/query.ts` reads and writes the list's address, and `studio/src/api/posts.ts` calls `GET /studio/posts`. Everything is a Server Component; the page's first-load JavaScript is the React and Next runtime alone (467,207 bytes uncompressed in `.next/diagnostics/route-bundle-stats.json`). The studio's tokens in `globals.css` use shadcn's names, but Tailwind's palette is switched off, so a class naming a missing token generates nothing.

The API's studio list (`api/src/posts/postgres-store.ts`) uses keyset paging on `(sort column, id)`. `sortValueText` formats the sort value as a timestamp for the cursor. The cursor (`api/src/posts/cursor.ts`) is base64url of `{ s, t, i }`, shared by the public and studio lists, with one 400-character limit. `web/src/format/cursor.ts` mirrors that limit for the public list.

Owner decisions:
- **JavaScript:** use plain HTML and CSS where they do the job as well, and JavaScript freely where it makes the page better. Navigation stays in the address.
- **Statuses and actions:** counts follow the search; Delete is confirmed in a dialog; row actions are optimistic.
- **Sorting:** title sort is in this change, status sort isn't.
- **Left out:** "New post" and the title link wait for the editor. The icon rail ships now, with Posts as its only section.
- **Components:** shadcn/ui on Base UI, with Lucide icons; the owner approved the five packages in §1 on 2026-12-29.
- **Look:** light and spacious (§7, direction E), with a section rail, rows of one height and slate with a bright orange accent, in both themes.

## Goals / Non-Goals

**Goals:**
- One page that finds a post quickly and changes its state without a page reload.
- An honest screen: an optimistic change that fails is undone and named, a pending row is visibly busy, and focus never gets lost.
- The API change stays small: one more sort value and a studio cursor limit.

**Non-Goals:**
- Counts that change optimistically. They update when the list is read again, a moment later.
- A client-side data layer (React Query, SWR). Server Components plus `refresh()` already give fresh data.
- A toast library. One inline message covers the only error case (§6).
- Loading skeletons on filter changes. A thin progress bar is enough (§7).

## Decisions

### 1. Components: shadcn/ui on Base UI, Lucide icons

shadcn/ui is not a runtime package. Its CLI copies each component's source into the repo (`studio/src/components/ui/`), and the studio owns it from then on. Base UI supplies the behaviour: focus handling, keyboard, ARIA ([Base UI accessibility](https://base-ui.com/react/overview/accessibility)). It is shadcn's default base and styles with Tailwind v4, which the studio already uses.

Packages (exact versions, all checked on npm):

| Package | Version | Why |
|---|---|---|
| `@base-ui/react` | 1.10.0 | Menu, AlertDialog and Dialog (for the phone's bottom sheets) behaviour and accessibility |
| `class-variance-authority` | 0.7.1 | Variants in Button and Badge |
| `cn` | 0.5.2 | shadcn's class merger for its Base UI styles (replaces `clsx` + `tailwind-merge`) |
| `lucide-react` | 1.96.0 | Icons; only the imported ones ship |
| `tw-animate-css` | 1.5.0 (dev) | CSS-only enter and leave animations the menu, dialog and sheet classes name |

**Not added: the `shadcn` package, nor a copy of its CSS.** shadcn's manual setup imports `shadcn/tailwind.css` (custom variants such as `data-open` and `data-closed`, plus accordion keyframes). That package is the CLI, with 32 dependencies. The plan was to copy the needed part of that file into the studio; during apply it turned out unnecessary: Tailwind v4's built-in `data-*` variants match the attributes Base UI sets, and `src/components/ui/classes.test.ts` proves every class the components use generates CSS. The CLI itself runs through `npx shadcn@4.24.1`, pinned, never installed.

Alternatives:
- **Radix primitives:** shadcn's older base.
- **React Aria Components:** the strongest accessibility support, but shadcn has no first-party styles for it, so we would write all of them ourselves.
- **Mantine or HeroUI:** complete styled libraries whose theming would fight the studio's tokens.
- **Our own components:** a menu and a dialog with correct focus and keyboard behaviour are what these libraries exist for.

Components: `button`, `badge`, `input`, `table`, `dropdown-menu`, `alert-dialog`, `sheet`, `popover` (for the "+N" tags).

**Integration:**
- **Alias:** `tsconfig.json` gains `"paths": { "@/*": ["./src/*"] }`. `components.json` is written by hand: style `base-nova`, `rsc: true`, `tsx: true`, `iconLibrary: lucide`, aliases `@/components`, `@/components/ui`, `@/lib/utils`, `@/hooks`, and `tailwind.css` pointing at `src/app/globals.css`. `shadcn init` is not run, because it would replace `globals.css` with its own palette. Any change the CLI makes to `globals.css` is reverted.
- **CSS imports** in `globals.css`: `@import 'tailwindcss'; @import 'tw-animate-css';`.
- **Tokens:** the components use colour utilities (`bg-popover`, `text-destructive`…) and raw variables (`var(--secondary)`, `var(--foreground)`, `var(--radius-md)`).
  - For each colour, `globals.css` adds `--color-<name>` in `@theme` with a dark value: `popover`, `popover-foreground`, `destructive`, `destructive-foreground`, `input`, `accent`, `accent-foreground`, `secondary`, `secondary-foreground`, `black`.
  - Raw variables get aliases on `:root` (`--secondary: var(--color-secondary)`, and so on), so both spellings resolve in light and dark.
  - `--radius-md` is Tailwind's own.
- **Guard:** `src/components/ui/classes.test.ts` builds every class the components use with `globals.css` and fails on any that generates no CSS (a colour `@theme` lacks, a variant nothing defines), and on any CSS variable they read that nothing defines.
- **Computed styles:** `e2e/styles.test.ts` checks the menu, dialog, badge and button colours in light and dark, and AA contrast for each new text and background pair.
- **Reduced motion:** under `prefers-reduced-motion: reduce`, `globals.css` turns the `tw-animate-css` animations off. A page test checks that the open menu's computed `animation-name` is `none` in that mode.
- **Lint and types:** the copied components run under the repo's ESLint (including `eslint-plugin-sonarjs`) and strict TypeScript (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`). Generated code that fails is edited, because it's ours. The studio README notes how to add and update components: a pinned CLI version, then review the git diff.

**Cost:** the page gains client JavaScript for the menu, dialog, sheets, rows and search. Task 3.1 and task 6.1 report the before and after delta of `firstLoadUncompressedJsBytes` for `/`, from `.next/diagnostics/route-bundle-stats.json`, in the studio README and the pull request. `next build` no longer prints first-load sizes.

### 2. API: `sort=title`

**Collation `uk-x-icu`.** It ships with the official postgres:18.7 image and comes from the same ICU data everywhere. Measured on the dev database:

```
"C"         : 10 years | 2 days | Banana | Zebra | apple | ... | Єнот | Іграшка | Абетка | ... | Ґанок
"und-x-icu" : ... | apple | Banana | ... | Абетка | абрикос | Ґанок | Гора | Ера | Єнот | Ирій | Іграшка ...
"uk-x-icu"  : ... | Абетка | абрикос | Гора | Ґанок | Ера | Єнот | Ирій | Іграшка | Їжак | Йод | ... | apple | Banana | eagle | éclair | Zebra
```

Only `uk-x-icu` follows the Ukrainian alphabet (`г` before `ґ`, `и` before `і`). It puts Cyrillic before Latin and ignores case except as a tie-break. Postgres ICU collations are deterministic, so titles that are equal under the collation but differ in their bytes still have one order, and `id` breaks exact ties. The database's `en_US.utf8` (libc) is not used, because its order depends on the host's C library.

**Code paths.** Three places branch on `sort=title`:
- **Ordering:** `ORDER BY (title IS NULL), title COLLATE "uk-x-icu" <dir>, id <dir>`.
- **Cursor value:** the selected `sort_value` is the title itself (or null), not `sortValueText`, which formats a timestamp and fails on text.
- **Cursor condition:** the `publishedAt` pattern's two cases. Either `title IS NULL OR (title COLLATE "uk-x-icu", id) <cmp> ($t COLLATE "uk-x-icu", $id)`, or `title IS NULL AND id <cmp> $id` after an untitled post.

The plan doesn't show the comparison's collation, so a behavioural test guards it. A `limit=1` walk in both orders through `Абетка`, `гора`, `Ґанок`, `Ера`, `Єнот` and `apple` would skip or repeat a post if the comparison used the database's default collation, where Latin sorts before Cyrillic.

**Cursor contents.** `t` holds the title for `sort=title`, or null for an untitled post. `decodeCursor` gets a title mode: a string of 1 to 200 code points with no NUL, or null. It is checked before it reaches SQL.

**Cursor length: a studio-only limit of 2,048.** Titles may hold any character except NUL, and `JSON.stringify` writes each control character as `\uXXXX` (6 bytes). The longest scope is `studio:published:<100-char tag>:title:desc:<43-char q hash>`. Measured lengths in that scope:
- 200 `U+0001` characters: 1,907 base64url characters;
- 200 emoji: 1,374;
- 200 three-byte characters (`中`): 1,107.

So:
- the studio route's `cursor` schema gets `maxLength: 2048`;
- `decodeCursor` takes the limit per call, 2,048 for studio and 400 for public;
- `GET /posts` and `GET /tags/{slug}/posts` keep 400, so `web/src/format/cursor.ts` stays right.

Tests cover both worst cases end to end, a crafted valid cursor of exactly 2,048 characters (accepted by `decodeCursor`), 2,049 characters (400) and a public cursor of 401 (400). The 2,049 and 401 cursors are a valid one at the limit plus one base64url character, which decodes to the same JSON, so only the length rule can reject them.

Alternative: a cursor holding only the post's id, with the API looking up its title. It stays short, but it breaks when that post is deleted (spec "Titled post deleted between pages").

**No index.** At today's size the sort is cheap. The backlog item on studio list indexes gains the title sort. Untitled posts come last in both orders, so the descending order is `(title IS NULL)` ascending, then title and id descending. One index scanned both ways can't serve that. The options are an index per direction, or a titled and an untitled query, each with its own index. Rejecting control characters in titles is a separate rule, added to the backlog.

### 3. Page data

`page.tsx` reads the address, then requests the list and the counts in parallel (`Promise.all`), with one `now` for the dates (§8). `createStudioApi` gains `countPosts({ tag, q })` with `listPosts`' error rules. The counts don't take `status`, because they say what each status link would show. Either request failing gives the error page.

Alternative, totals (counts with no `q`): rejected by the owner, because a count should match what choosing it shows. GitHub's Open/Closed counts work the same way.

### 4. The address

`ListQuery` gains `q` and the `title` sort. `readListQuery`:
- treats a `q` that is blank after `trim()` (JavaScript's `\s`, the same set as the contract's pattern) as not given;
- rejects a `q` over 100 code points (`[...q].length`, as Ajv counts), one containing NUL, and a repeated `q`.

The studio's cursor limit becomes 2,048. `listHref` writes `q` after `tag`. Every status link, header link and sort choice is built by `listHref`, without a cursor.

**Header rule:** the sorted column flips `order`. Another column starts at `asc` for title and `desc` for dates. On phones a sort button beside the search field shows the current sort in short ("Updated ↓", "Title A–Z", "Title Z–A"); its accessible name is the full choice ("Sort: Title, Z to A"). It opens a bottom sheet listing all eight combinations (Last updated, Created and Published, each newest or oldest first; Title A to Z and Z to A), the current one checked. Each is a link built by `listHref`, and choosing one closes the sheet.

### 5. Search field

`search-field.tsx`, a client component.

- **State:** the field is controlled by local state, because its value has two sources: typing and browser navigation. A `useEffect` on the URL's `q` copies the URL into the field only when the URL changed by navigation the field didn't start (Back, Forward, a status link, Clear search). It compares against the last `q` the field itself sent. The field is never re-keyed, so focus and caret survive every update.
- **Sending:** typing schedules a 300 ms timer. When it fires, it reads the current address (`useSearchParams()` at that moment, not a captured query), sets `q` (trimmed, removed when blank) and calls `router.replace` inside `startTransition`. `replace` keeps typing out of the history.
- **Cancelling:** the timer is cancelled on unmount, and on any address change the field didn't make. So a status or sort link followed during the pause wins, and the pending search doesn't undo it.
- **Enter:** the form's submit handler calls `preventDefault`, cancels the timer and sends at once.
- **Limits:** `maxLength={100}` counts UTF-16 units, which is stricter than the API for emoji, so the field can never send too much.

The tag chip next to the field shows the slug, with a remove button (a link built by `listHref`).

### 6. Row actions

**Server Actions** in `src/app/actions.ts` (`publishPost`, `unpublishPost`, `deletePost`), thin wrappers over tested helpers in `src/api/posts.ts`:
- each checks that `id` is a UUID before calling the API, because a Server Action is a public POST endpoint;
- each returns `{ ok: true }`, `{ ok: false, reason: 'gone' }` (publish got 404) or `{ ok: false }`, never the API's text;
- on success and on `gone` it calls `refresh()` (`next/cache`, in Next 16.5.3). That reruns the page's Server Components, list and counts included, in the same response, and clears the pages kept for Back and Forward ([docs](https://nextjs.org/docs/app/api-reference/functions/refresh));
- a 404 counts as done for unpublish and delete, because the post is in the state the owner asked for.

Next checks the `Origin` of Server Action requests against `Host`. `src/proxy.ts` limits `Host` to this machine, and `Referrer-Policy: same-origin` keeps `Origin` real.

**Optimistic state and pending rows.** `post-list.tsx` (client) takes the page's items as props and keeps:
- `useOptimistic(items, reducer)`, with `{ type: 'status', id, status }` and `{ type: 'remove', id }`;
- a pending set of post ids in state;
- one error message and one announcement in state.

An action:
1. adds its id to the pending set;
2. in `startTransition`, applies the optimistic change and awaits the Server Action;
3. then removes the id and sets the announcement (`Published "Plans".`) or the error.

When the transition ends, React drops the optimistic state. After success or `gone` the props are already the refreshed list. After a failure they are the old list, so the row comes back without rollback code.

A pending row has `aria-busy="true"`, reduced opacity and an `aria-disabled` menu button, so it can't start a second action while the first is queued. Next runs Server Actions one at a time, so another row's action can queue behind a slow one. The other rows stay usable, and a thin progress bar under the toolbar shows while anything is pending. **Feedback** is one message bar under the toolbar, sticky so it stays in view while the list scrolls. A success or "no longer exists" message never replaces an error. Another row's queued action can finish after one failed, and that failure stays until it is dismissed or a new action starts.
- **Success:** `Published "Plans".` in a polite `aria-live` region, visible for five seconds. This matters when the row leaves a filtered list (publishing from Drafts).
- **Failure:** `role="alert"`, with a dismiss button, visible until the next action.

The message bar never takes focus.

**Focus.**
- **After a delete:** focus goes to the menu button of the row that took the deleted one's place, or of the new last row when there is none, or to the "Posts" `h1` (`tabIndex={-1}`) when the list is empty. It moves after the refresh renders.
- **After a failure:** focus returns to the restored row's menu button, or to the "Posts" `h1` when the post is gone (publish got 404).
- **After publish or unpublish:** once the result renders, the list moves focus to the row's menu button. When the row has left the shown list (a status tab), focus goes to the "Posts" `h1` instead.
- **While an action waits:** the row's menu button is `aria-disabled`, not `disabled`, so it keeps focus. The menu and the sheet refuse to open.
- **Closing the delete dialog:** Cancel and Escape return focus to the row's menu button, or to the "Posts" `h1` when a refresh removed the row while the dialog was open. After a confirmed delete, `finalFocus` returns `false`, so Base UI moves nothing, and the list moves focus as above. Base UI treats `null` as "use the default", which could focus another row's earlier trigger.

Alternatives:
- **`router.refresh()` from the client:** an extra round trip.
- **`revalidatePath('/')`:** that is for cached data, and the studio caches nothing.
- **Sonner toasts:** one more package, and `next-themes` for shadcn's wrapper, for one kind of message.

**Wording for untitled posts.** Names in messages, the dialog and the menu button use the title in quotes, or "the post from {date}" with the date as the list shows it ("the post from 27 December 2026"). One helper, `postName(post)`, in `src/format/`.

**Delete dialog.** One `AlertDialog` per list, opened for the chosen post. It reads `Delete "Hello"?`, then "This can't be undone.", with Cancel (focused) and a destructive Delete. Confirming closes the dialog, then runs the optimistic remove. Cancel and Escape return focus to the row's menu button.

**Menu.** A `DropdownMenu` per row. Its trigger is an icon button named `Actions for {postName}`, 32 px in the table and 44 px on phones. On phones the same trigger opens a bottom `Sheet` instead of the dropdown. The sheet starts with the post's title, status, its exact updated, created and first published dates, and its tag links. Then come the same items as 52 px rows. The items:
- View on site: a link item, `target="_blank"`, `rel="noopener noreferrer"`, with an external-link icon;
- Publish or Unpublish;
- a separator, then Delete in the destructive colour.

### 7. Layout and look

**How the direction was chosen.**
- **Round 1:** the studio's current look, with a status sidebar (A) or tabs (B).
- **Round 2:** a mix of the owner's two references (C, navy panel and card).
- **Round 3:** three more references and the Fikri video, with the owner asking for lighter, spacious, fewer frames but some structure, balanced colours, both themes (D).
- **Round 4:** the owner added three things to D, giving **E, the direction this change builds**:
  - rows of one height, with long titles cut by an ellipsis;
  - a left rail for the studio's sections, because Posts is one of many: contact messages, meetups, videos and shorts, texts, links with QR codes;
  - the blue-grey shades with a bright orange accent from the second reference, in both themes.

The sources are in `mockups/`: `index.html` (A, B), `light.html` (D) and `rail.html` (E). `rail.html?later=1` shows the rail with future sections for illustration only; this change ships Posts alone.

**Structure.** The full composition (rail, status panel, table) is for 1280 px and up. From 1024 to 1279 px the rail and the table stay, and the statuses move into tabs above the toolbar (the phone's tabs), because the rail and the 15rem panel together would leave the title column too narrow at 1024. Both widths are checked (task 6.1).
- **Rail, 76 px:** the far-left column, tinted the lightest slate and divided by a hairline. At the top is an ink "M" mark. It isn't a link, because its only destination would duplicate Posts. Then one link per section: icon on a 40 by 36 tile, with a small label under it. The current section's tile is filled bright orange with a white icon. There are labels under the icons, not tooltips, so every item is readable without hovering.
- **Status panel, 15rem (1280 px and up):** a small uppercase "Status" label, without repeating "Posts" (the rail and the heading say it), then All, Drafts and Published, each with an icon and a count chip. The current one is on a light slate fill, and its count chip is ink.
- **Page:** a bold 30 px "Posts" heading with generous space under it, the toolbar (search with a hairline, tag chip), then the table. There is no card, frame or shadow around the list.
- **Table:** a soft slate rounded header band, then rows of one fixed height (about 68 px) divided by hairlines.
  - The first line is the title, with an ellipsis and the full title in `title`. The DOM keeps the whole text for screen readers.
  - The second line has up to three muted tag links and a small "+N" button (named "2 more tags"), which opens a `Popover` with the remaining tag links. A post without tags has no second line. Its title centres on the row, in line with the other columns, and the row's fixed height keeps every row the same. An empty line kept the title high, out of line with the dates (owner, 2026-12-29).
  - A row takes the header band's `muted` fill while the pointer is over it. The first try, `muted` at 60%, was too faint to see.
  - Cells are vertically centred, and the "…" buttons are borderless.
- **Phone (below 1024 px), designed for the phone rather than squeezed from the laptop.** It follows the owner's Nova Poshta app reference: few elements, big touch targets, details on demand.
  - **Top of the page:** no bar. The large "Posts" heading, then a row with the search field (filled slate, 44 px) and the sort button showing the current sort in short.
  - **Statuses:** text tabs with counts (All 42 · Drafts 7 · Published 35). The current one is in ink with a bright orange 2 px underline, on a hairline.
  - **Tag filter:** the tag chip shows only while a filter is active. Its remove control has a 44 by 44 px hit area.
  - **Rows:** compact rows with the title (two lines at most, then "…") or the untitled date, then one line with the status word and its coloured dot and the labelled sorted date ("Published · Updated 3 hours ago", "Draft · Created 2 days ago", "Published · First published 24 Dec 2026"; sorted by title it shows Updated). A vertical "…" with a 44 by 44 px hit area sits on the right. There are no tags, slugs or exact dates in the row: they are in the row's bottom sheet (§6), whose tag links and actions are 44 px tall. Rows are separated by hairlines.
  - **Sheets:** the sort choices and the row actions open as bottom sheets with a grab handle, modal, closing on Escape, the scrim or a choice. They are shadcn's `sheet` with `side="bottom"`, on Base UI Dialog.
  - **Paging:** "Next page" is a centred, filled slate button.
  - **No section navigation in this change.** With Posts the only section, a menu or bar would lead nowhere else. When the second section arrives, phones get a bottom navigation bar: up to four sections, a centre bright orange "+" tile for "New post" (with the editor), and "More" opening a sheet with the rest. This is the reference's pattern, and it scales past five sections through "More". `rail.html?later=1` and `phone.html?later=1` show that state for illustration only. Notes for that change: "More" uses an ellipsis icon, so it doesn't look like Links; labels are at least 12 px; the page keeps bottom padding so paging never sits behind the bar; and the "+" is a real link named "New post".
- **Mockup sources:** `rail.html` is the laptop source (1024 to 1280 px and up); its narrow layout is superseded. `phone.html` is the only phone source.
- **Sections:** one list in `src/app/sections.ts` (`{ href, label, icon }`) feeds the rail, and later the bottom bar and its "More" sheet, so a new section is one entry. The rail is in the root layout, so the 404 and error pages have it too.

**"New post" (later, with the editor).** On a laptop it goes on the right of the heading row, as a bright orange button. White text on `#ea580c` is 3.56:1, which fails AA for a normal-size label, so that button will use `#c2410c` with white (5.18:1), or the bright orange with a dark label. The editor change decides. On a phone it is the "+" tile in the bottom bar; an icon needs only 3:1. The layout leaves the heading row's right side free for it.

**Colour.** Blue-grey slate does the structure in light, neutral zinc does it in dark, and one orange does the accent.
- **Light:**
  - page `#ffffff`, rail `#f8fafc`, header band and current fills `#f1f5f9`, hairlines `#e2e8f0`;
  - text `#1e293b`, secondary text `#5d6b7f`: 5.42:1 on white and 4.95:1 on `#f1f5f9`. The earlier `#64748b` measured 4.34:1 on `#f1f5f9`, below AA, for the search placeholder and header text.
- **Dark:** Tailwind's zinc. The owner chose it over mockup E's slate on 2026-12-29, because slate read as navy across a whole dark page. The three options are in `mockups/rail.html?scheme=dark&palette=slate|grey|zinc`.
  - page `#18181b`, rail `#0f0f11`, panels, sheets, popovers and header band `#27272a`;
  - hairlines and separators `#3f3f46`, so dividers and the sheet's grab handle stay visible on `#27272a`;
  - text `#e4e4e7`, secondary text `#a1a1aa` (6.85:1 on `#18181b`).
- **Bright orange `#ea580c`** fills the current rail tile, behind a white icon, in both themes. An icon needs 3:1, and white on `#ea580c` is 3.56:1. Orange text uses the deeper `#c2410c` in light (5.18:1 on white) and `#fb923c` in dark (7.83:1 on `#18181b`). That covers the sorted column's arrow, the focus ring and emphasised links. White text on the bright orange would fail AA (3.56:1), so the bright orange never carries text.
- **Status badges:** a soft tint with a coloured dot, amber for Draft and green for Published, in words. Destructive red only on Delete.
- **Themes:** every token has a light and a dark value, and the system setting chooses between them, as today. The toggle is roadmap item 2.

**Rejected from the references:** stat cards, maps, avatars, folders and views, "Manage Table", "View Settings", greeting, plan card, "Customize" and "Add New" buttons, breadcrumbs, command search, C's navy panel and card frame, and future sections in the rail before they exist.

**Mechanics:**
- **Markup:** table and stacked rows are two markups from the same data. The one not in use is `display: none`, so it's out of the accessibility tree. One `<table>` restyled into blocks loses its table semantics in Safari. Each markup has its own menus, sharing one dialog.
- **Empty and error states:** the empty state is a dashed hairline box with a bold line and an outlined action. The error alert is a softly tinted bar above the list.
- **Motion:** menu, dialog and sheets animate for 150 ms (sheets slide up); with reduced motion they don't (§1).
- **Touch targets:** below 1024 px, every interactive element has a 44 by 44 px hit area, in the list and in the sheets. Small visuals such as the tag chip's ×, the "…" and tag links get their size from padding or a hit-area pseudo-element, not by growing the visual.

### 8. Dates

The relative text and the exact value are computed on the server from one `now` per request and passed to the client list as strings (`{ text, exact, iso }`). Computing them in the client component would render once on the server and again at hydration, and a different minute would mismatch.

- **Relative text:** `formatRelative(iso, now)` in `src/format/date.ts` uses `Intl.RelativeTimeFormat('en-GB', { numeric: 'always' })`, so it says "1 day ago" rather than "yesterday", which would be wrong for 30 hours ago late in the evening.
- **Older dates:** seven days or more gives `formatShortDate` (`27 Dec 2026`, London).
- **Exact value:** the existing `formatDateTime`.
- **Markup:** each date is `<time dateTime={iso} title={exact}>{text}<span class="sr-only">, {exact}</span></time>`. The exact value is in the accessible text everywhere, and `title` is an extra on a laptop. On phones the row's bottom sheet shows the exact dates. Making 60 dates focusable for a tooltip would bury the keyboard path.
- **Page tests:** the fake API builds its dates relative to the moment of each request, so the expected text doesn't age.

### 9. View on site

`SITE_URL` is read at request time, like `API_URL`, with trailing slashes trimmed. The link is `${SITE_URL}/posts/${encodeURIComponent(slug)}`, the public site's post route (`web/src/app/posts/[slug]`). When it's unset, the item is left out. The studio README's dev command becomes `API_URL=http://127.0.0.1:3000 SITE_URL=http://127.0.0.1:3001 npm run dev -w studio`, so the normal setup has the link. Refusing to start without it was rejected: the list is useful without the link, and the page tests run several servers without it.

### 10. Tests

- **API** (Vitest, real Postgres):
  - title order, null placement and ties;
  - the alphabetical walk that guards the collation in the cursor condition;
  - the deleted-post walk;
  - both worst-case cursors and the 2,048 and 2,049 limits;
  - the public 400 limit;
  - a title cursor rejected by another sort;
  - the contract test for the enum and the studio `maxLength`.
- **Studio unit** (Vitest):
  - `readListQuery` and `listHref` with `q` and title;
  - `formatRelative` at each boundary;
  - `postName`;
  - the action helpers' id check and 404 rules (fake `fetch`);
  - `countPosts`;
  - the component-token guard.
- **Page tests** (Playwright):
  - The fake API learns `GET /studio/posts/counts`, `q` and `sort=title`. It builds dates relative to each request.
  - It gains an `/actions/` variant that keeps a small in-memory list, with `POST /__reset`, canned failures by post id (500, 404, an answer that never comes) and an optional delay to observe optimistic and busy states.
  - A fourth studio server (3203) points at that variant with `SITE_URL` set.
  - Tests already run one at a time (`workers: 1`), so the shared state is safe.
  - JavaScript stays on. The existing no-JavaScript settings are removed with the requirement.
- **Design:** the Impeccable detector runs after each UI task (`impeccable detect --json --changed` in `studio/`). Kiro has no detector hook (`.impeccable/config.json` has it off). Findings are fixed in the same task.

### 11. Shape brief (Impeccable)

1. **Who and when:** the owner at a laptop, later a phone. Operate mode: get a task done fast and trust the post states shown.
2. **Main task and success:** find a post (search, status, sort) and publish, unpublish or delete it in two clicks, seeing the result at once. Proof is the owner's real posts through the API.
3. **Direction:** E (§7). It is light and spacious: system fonts, slate neutrals, hairlines instead of frames, and one bright orange accent for what is current. Rows have one height, and a left rail carries the studio's sections. It keeps the references' hierarchy (rail, status panel with counts, bold heading, toolbar, table with sortable headers, a "…" per row) and rejects their decoration. The table is the focal point.
4. **Scope:** a production-ready list page and its menu, dialog, sheets and messages, plus the studio's shell (the section rail) and its palette, which moves from blue to slate and orange. Unchanged: the 404 and error pages (apart from the new shell around them), the untitled-post look, the London times. Anti-goals: stat cards, avatars, folders, bulk selection, frames around the list, shadows apart from the menu and dialog, decorative colour, motion beyond the 150 ms fades.
5. **States and ranges:**
   - 0 to many posts, 20 per page;
   - titles of 1 to 200 characters with long words, Cyrillic and Latin;
   - untitled posts with slugs up to 100 characters; 0 to many tags;
   - no posts, no match for filters, no match for a search, an empty later page;
   - a bad link, an expired page link, an API error;
   - a pending action, a failed action, a post deleted elsewhere.
6. **Interaction and layout:** §4 to §8.
7. **Constraints:** English UI only; 375 px with no sideways scroll; 44 px touch targets on narrow screens; both colour schemes; AA contrast for the new tokens; nothing from the API's errors on screen.

## Risks / Trade-offs

- [An ICU upgrade in a future Postgres image changes the collation's order] → Cursors issued before the upgrade may skip or repeat a post once. Postgres warns about collation version mismatches, and the deploy change will handle upgrades.
- [Optimistic delete while a later page is open] → `refresh()` re-reads the same cursor, and the keyset cursor stays valid when rows before it go away (spec "Post deleted between pages").
- [A slow action queues the next one] → Next runs Server Actions one at a time, so a second row's action can wait up to the first one's 8-second timeout. Busy rows and the progress bar make the wait visible, and it is rare for one person.
- [shadcn's copied code drifts from upstream] → It is ours by design; updates are deliberate (README).
- [Client JavaScript grows] → The delta is measured and reported (§1). The page stays server-rendered, and only the list, search, menu, sheets and dialog hydrate.

## Migration Plan

None. There is no data change. The contract change only adds a sort value and lengthens the studio cursor limit, so existing clients keep working. The studio is local only.
