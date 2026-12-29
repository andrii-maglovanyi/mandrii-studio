# Design

## Context

See proposal.md for why. The current list is in `studio/src/app/page.tsx`, `post-row.tsx` and `list-form.tsx`. `studio/src/list/query.ts` reads and writes the list's address, and `studio/src/api/posts.ts` calls `GET /studio/posts`. Everything is a Server Component, with no client JavaScript of its own. The studio's tokens in `globals.css` use shadcn's names, but the palette is switched off, so a class naming a missing token generates nothing.

The API's studio list (`api/src/posts/postgres-store.ts`) uses keyset paging on `(sort column, id)`. Its cursor (`api/src/posts/cursor.ts`) is base64url of `{ s, t, i }`, where `t` must be a timestamp (or null for `publishedAt`), and the contract caps `cursor` at 400 characters. The publication and delete routes exist (`PUT`/`DELETE /studio/posts/{id}/publication`, `DELETE /studio/posts/{id}`), and so does `GET /studio/posts/counts`.

The owner has decided:
- JavaScript is fine for interaction. Navigation stays in the address, which costs nothing.
- Counts follow the search.
- Delete is confirmed in a dialog.
- Row actions are optimistic.
- Title sort is in this change and status sort isn't.
- "New post" and the icon rail wait for later.
- shadcn/ui on Base UI with Lucide.

## Goals / Non-Goals

**Goals:**
- One page that finds a post quickly and changes its state with no page reload.
- An honest screen: an optimistic change that fails is undone and named.
- The API change stays small: one more sort value and a longer cursor.

**Non-Goals:**
- Counts that change optimistically. They update when the list is read again, a moment later.
- A client-side data layer (React Query, SWR). Server Components plus `refresh()` already give fresh data.
- A toast library. One inline message covers the only error case (§6).

## Decisions

### 1. Components: shadcn/ui on Base UI, Lucide icons

shadcn/ui is not a runtime package. Its CLI copies each component's source into the repo (`studio/src/components/ui/`), and from then on the studio owns it. The components depend on a small set of packages:

| Package | Version | Why |
|---|---|---|
| `@base-ui/react` | 1.10.0 | Behaviour and accessibility of Menu, Dialog (AlertDialog) and Select: focus handling, keyboard, ARIA |
| `class-variance-authority` | 0.7.1 | Variants in Button and Badge |
| `cn` | 0.5.2 | shadcn's class merger for its Base UI styles, in place of `clsx` + `tailwind-merge` |
| `lucide-react` | 1.96.0 | Icons (menu, sort arrows, search, external link, trash). Only the imported icons ship |
| `tw-animate-css` | 1.5.0 (dev) | The CSS-only enter and leave animations the menu and dialog classes name. It honours `prefers-reduced-motion` through our own rule (§7) |

Components to add: `button`, `badge`, `input`, `table`, `dropdown-menu`, `alert-dialog`, `select`. Run with a fixed CLI version (`npx shadcn@4.24.1 add …`) after writing `components.json` by hand (style `base-nova`, `rsc: true`, `tsx`, aliases into `src/`). `shadcn init` is not run, because it would replace `globals.css` with its own oklch palette. Any rewrite of `globals.css` the CLI makes is reverted, and only the missing tokens are added: `popover`, `popover-foreground`, `destructive`, `destructive-foreground`, `input`, `accent`, `accent-foreground`, `secondary`, `secondary-foreground`, `black` (for the dialog's backdrop). Each new token gets light and dark values and an entry in `e2e/styles.test.ts`. That test is extended to fail when a class in `src/components/ui/` names a colour token that `@theme` doesn't define, which closes the backlog item about missing tokens.

**Why shadcn on Base UI.**
- **Maintenance:**
  - shadcn: 132k GitHub stars, CLI 4.24.1 released on 4 Dec 2026.
  - `@base-ui/react`: about 36.6M weekly downloads, 1.10.0 released on 18 Dec 2026. MUI maintains it, with people who built Radix and Floating UI.
- **Standards:** Base UI follows the WAI-ARIA patterns for menu, dialog and listbox.
- **Fit:** shadcn's own default base is now Base UI. It styles with Tailwind v4, which the studio already uses. Its token names are the ones already in `globals.css`.

Alternatives:
- **Radix primitives:** shadcn's original base, with about 32.8M weekly downloads. It is maintained again, but shadcn's own default moved to Base UI, so it would be the older path.
- **React Aria Components** (Adobe): the strongest accessibility and internationalisation, about 8.4M weekly downloads. It has more API surface, and shadcn has no first-party styles for it, so we would write every style ourselves.
- **Mantine or HeroUI:** complete styled libraries with their own theming and runtime CSS. They are heavier and would fight the studio's tokens.
- **Our own components, no packages:** a menu and a dialog with correct focus and keyboard behaviour are exactly the work these libraries exist to do.

Cost: client JavaScript for the list page grows. Task 3.1 records the page's first-load JS from `next build` before the components are added, and task 7.2 records it after.

### 2. API: `sort=title`

**Collation `uk-x-icu`.** It ships with the official postgres:18.7 image (ICU) and comes from the same ICU data everywhere. Measured on the dev database:

```
"C"         : 10 years | 2 days | Banana | Zebra | apple | ... | Єнот | Іграшка | Абетка | ... | Ґанок
"und-x-icu" : ... | apple | Banana | ... | Абетка | абрикос | Ґанок | Гора | Ера | Єнот | Ирій | Іграшка ...
"uk-x-icu"  : ... | Абетка | абрикос | Гора | Ґанок | Ера | Єнот | Ирій | Іграшка | Їжак | Йод | ... | apple | Banana | eagle | éclair | Zebra
```

Only `uk-x-icu` puts `г` before `ґ` and `и` before `і`, which is the Ukrainian alphabet. It sorts Cyrillic before Latin and ignores case except as a tie-break. Postgres ICU collations are deterministic, so titles that are equal under the collation but differ in their bytes still have one order, and `id` breaks exact ties. The database's own `en_US.utf8` (libc) is not used, because its order depends on the host's C library.

**Order and paging.** `ORDER BY (title IS NULL), title COLLATE "uk-x-icu" <dir>, id <dir>`. Untitled posts come last in both orders, ordered by `id`, which is the same pattern `publishedAt` already uses for its nulls. The cursor condition has the same two cases as `publishedAt`: the `(title COLLATE "uk-x-icu", id)` row comparison, or `title IS NULL AND id <cmp>`. The collation is applied on both sides of the row comparison. A test with the `EXPLAIN` text checks that the comparison uses it.

**Cursor.** `t` holds the title for `sort=title`, and null for an untitled post. `decodeCursor` gets a third mode: a title value is a string of 1 to 200 code points with no NUL, checked before it reaches SQL.

The longest cursor is a 200-emoji title (800 bytes of UTF-8) in the longest scope (a 100-character tag plus the q hash). That comes to about 1,420 base64url characters. The contract's `cursor` maxLength and the cursor module's limit become 1,500, and the studio's limit follows the contract. A test builds that cursor and checks that it is under the limit and accepted (spec "Longest title in a cursor").

Alternative: a cursor with only the post's id, where the API looks up its title. It would stay short, but it breaks when that post is deleted (spec "Titled post deleted between pages"). So the title goes in the cursor.

**No index.** At today's size the sort is cheap. The existing backlog item on studio list indexes gains `(title COLLATE "uk-x-icu", id)`.

### 3. Page data

`page.tsx` reads the address, then requests the list and the counts in parallel (`Promise.all`). `createStudioApi` gains `countPosts({ tag, q })` with the same error rules as `listPosts`. The counts don't take `status`: they say what each status link would show. Either request failing gives the error page.

Alternative, totals: counts with no `q`. The owner chose counts that follow the search, because a count should match what clicking it shows. GitHub's Open/Closed counts work the same way.

### 4. The address

`ListQuery` gains `q` and the `title` sort. `readListQuery`:
- treats a `q` that is blank after `trim()` (JavaScript's `\s`, the same set as the contract's pattern) as not given;
- rejects a `q` over 100 code points (`[...q].length`, the way Ajv counts) or one containing NUL;
- rejects a repeated `q`.

`listHref` writes `q` after `tag`. Each header and status link is built by `listHref`, which drops `cursor`.

Header rules: following the sorted column flips `order`. Another column starts at `asc` for title and `desc` for dates. The phone sort select offers the eight combinations ("Last updated, newest first" … "Title, Z to A").

### 5. Search field

A client component (`search-field.tsx`). It is a `<form method="get" action="/">` with hidden inputs for status, tag, sort and order, and an `<input type="search" name="q" maxLength={100}>`. Without JavaScript, Enter sends it as a normal GET.

With JavaScript, input is debounced by 300 ms, then `router.replace(listHref({...query, q, cursor: undefined}))` runs inside `startTransition`. `replace` rather than `push`, so each keystroke doesn't add a history entry. `maxLength` counts UTF-16 units, so it is stricter than the API for emoji and can never send too much. The field keeps what the owner typed while the page re-renders (uncontrolled, `defaultValue`, with a `key` taken from the URL's `q`, so Back resets it).

### 6. Row actions

**Server Actions** in `src/app/actions.ts`: `publishPost(id)`, `unpublishPost(id)` and `deletePost(id)`.
- Each checks that `id` is a UUID before calling the API. A Server Action is a public POST endpoint, and the API's id is a UUID.
- Each returns `{ ok: true }` or `{ ok: false }`. It never returns the API's text.
- On success it calls `refresh()` (`next/cache`, in Next 16.5.3). That reruns the page's Server Components, list and counts included, and clears the pages kept for Back and Forward ([docs](https://nextjs.org/docs/app/api-reference/functions/refresh)).
- A 404 counts as done for unpublish and delete, because the post is already in the state the owner asked for. For publish it is a failure: the post is gone.

Next checks the `Origin` of Server Action requests against `Host`. `src/proxy.ts` already restricts `Host` to this machine, and `Referrer-Policy: same-origin` keeps `Origin` real.

**Optimistic UI.** The list's rows live in a client component (`post-list.tsx`) that takes the page's items as props and keeps `useOptimistic(items, reducer)`. The reducer handles `{ type: 'status', id, status }` and `{ type: 'remove', id }`. An action runs in `startTransition`: it applies the optimistic change, awaits the Server Action, and on `{ ok: false }` sets the error message.

When the transition ends, React drops the optimistic state. After a success the props are already the refreshed list. After a failure they are the old list, so the row comes back by itself, with no manual rollback code.

The error is one inline `role="alert"` message above the list, with a dismiss button, and it is cleared by the next action.

Alternatives:
- **`router.refresh()` from the client after the action:** an extra round trip. `refresh()` inside the action returns the new page in the same response.
- **`revalidatePath('/')`:** it is for cached data, and the studio caches nothing.
- **Sonner toasts:** one more package (and `next-themes` for shadcn's wrapper), for a single kind of message.

**Delete dialog.** One `AlertDialog` per list, opened with the chosen post. Its title is `Delete "Hello"?`, or `Delete the post from 27 December 2026?` for an untitled post. The text is "This can't be undone.", with Cancel and a destructive Delete button. Focus starts on Cancel, as for any destructive confirmation. Confirming closes the dialog, then runs the optimistic remove.

**Menu.** A `DropdownMenu` per row. Its trigger is an icon button whose accessible name is "Actions for {title or date}". View on site is a link item (`target="_blank"`, `rel="noopener noreferrer"`) with an external-link icon.

### 7. Layout

- **From 1024 px up (`lg`):** a sidebar (about 14rem) with "Mandrii Studio" and the status links with counts. Next to it, the main column: the "Posts" heading, then the toolbar (search, tag chip), then the table, then paging. 1024 px leaves room for the title plus five narrow columns. At `md` (768 px), the sidebar would squeeze the title column to about 250 px.
- **Below 1024 px:** a top bar with "Mandrii Studio", the status links as a row of tabs with counts, the toolbar with the sort select, and stacked rows.
- **Table and stacked rows:** two markups from the same data in one client component. The one not in use is `display: none`, so it is out of the accessibility tree and announced once. One responsive `<table>` restyled into blocks loses its table semantics in Safari, so it isn't used. Each layout has its own menus, sharing one dialog.
- **Untitled posts:** keep their current look and accessible name in both layouts.
- **Touch targets:** 44 px on narrow screens, as today.
- **Motion:** menu and dialog fade and scale for 150 ms from `tw-animate-css`. Under `prefers-reduced-motion: reduce`, `globals.css` sets those animations to `none`.

### 8. Dates

The relative text is computed on the server, from one `now` per request, and passed to the client list as strings: `{ text, exact, iso }` per date. Computing it inside the client component would render once on the server and again at hydration, and a different minute would mismatch.

`formatRelative(iso, now)` lives in `src/format/date.ts` and uses `Intl.RelativeTimeFormat('en-GB', { numeric: 'always' })`. `'always'` gives "1 day ago", not "yesterday", which would be wrong for 30 hours ago late in the evening. The rules are elapsed time, as in the spec. Seven days or more gives `formatShortDate` (`27 Dec 2026`, London).

The exact value is the existing `formatDateTime`, shown in the `<time>`'s `title`. A tooltip component was not chosen: dates aren't interactive, and making 60 of them focusable would bury the keyboard path.

### 9. View on site

`SITE_URL` is read at request time, like `API_URL`, with trailing slashes trimmed. The link is `${SITE_URL}/posts/${encodeURIComponent(slug)}`, the public site's post route (`web/src/app/posts/[slug]`). Unset, the item is left out, and the studio README says to set it (`http://127.0.0.1:3001` locally). Alternative: refuse to start. That was rejected, because the list is useful without the link, and the page tests run several servers without it.

### 10. Tests

- **API (Vitest, real Postgres):** title order, null placement, ties, the walk, the deleted-post walk, the longest cursor, a `sort=title` cursor rejected by another sort, the `EXPLAIN` collation check, and the contract test for the new enum and `maxLength`.
- **Studio unit (Vitest):** `readListQuery` and `listHref` with `q` and `title`, `formatRelative` at each boundary, the action helpers' id check and 404 rules (with a fake `fetch`), and `countPosts`.
- **Page tests (Playwright):**
  - The fake API learns `GET /studio/posts/counts`, `q` and `sort=title`, and gains an `/actions/` variant that keeps a small in-memory list. That variant has `POST /__reset` and canned failures by post id (500, and an answer that never comes, for the "row comes back" cases). Its responses can be delayed, which lets a test see the optimistic state before the API answers.
  - A fourth studio server (3203) points at that variant with `SITE_URL` set.
  - Tests already run one at a time (`workers: 1`), so the shared state is safe.
  - Navigation tests keep JavaScript off. Search-as-you-type, menu, dialog and action tests turn it on.
- **Design:** the Impeccable detector runs after each UI task (`impeccable detect --json --changed` in `studio/`), not only at the end, because Kiro has no detector hook (the hook is off in `.impeccable/config.json`). Findings are fixed in the same task.

### 11. Shape brief (Impeccable)

1. **Who and when:** the owner at a laptop, later a phone. Impeccable's Operate mode: get a task done fast and trust the post states shown.
2. **Main task and success:** find a post (search, status, sort) and publish, unpublish or delete it in two clicks, seeing the result at once. Proof is the owner's real posts through the API.
3. **Direction:** the incumbent studio look: system fonts, one neutral palette, one blue primary, status badges in words. shadcn/ui's quiet defaults fit that look. Laid out like the reference: a sidebar of statuses with counts, a heading row, a toolbar, a table with sortable headers and a "…" per row. The focal point is the table. Nothing in the chrome competes with it.
4. **Scope:** a production-ready list page and its menu and dialog. Unchanged: the 404 and error pages (apart from the new layout around them), the untitled-post look, the London times. Anti-goals: stat cards, avatars, folders, bulk selection, decorative colour, motion beyond the menu and dialog fades.
5. **States and ranges:** 0 to many posts (20 per page). Titles from 1 to 200 characters with long words. Untitled posts with slugs up to 100 characters. 0 to many tags. Empty states: no posts, no match for filters, no match for a search, a later page with nothing left. Plus a bad link, an expired page link, an API error, an action in flight (optimistic) and an action that failed.
6. **Interaction and layout:** §4 to §7. The sorted header shows an arrow and `aria-sort`. The current status shows with `aria-current="page"` and a filled background. Focus is visible everywhere. Escape closes menu and dialog, and focus goes back to the trigger.
7. **Constraints:** English UI only, 375 px with no sideways scroll, 44 px touch targets on narrow screens, both colour schemes, WCAG AA contrast for the new tokens, and nothing from the API's errors on screen.

## Risks / Trade-offs

- [An ICU upgrade in a future Postgres image changes the collation's order] → Cursors issued before the upgrade may skip or repeat a post once. Postgres warns about collation version mismatches, and the deploy change will handle upgrades.
- [Optimistic delete while a later page is open] → `refresh()` re-reads the same cursor, and the keyset cursor stays valid when rows before it go away (existing spec "Post deleted between pages").
- [Two quick actions on different rows] → Each runs in its own transition. React keeps the optimistic state until all pending transitions settle, then shows the refreshed list.
- [shadcn's copied code drifts from upstream] → It is ours by design. Updates are deliberate: re-add a component with a pinned CLI version and review the git diff, as the studio README will say.
- [Client JavaScript grows from almost none] → It is measured before and after (§1). The list stays server-rendered, and only the rows, search, menu and dialog hydrate.
- [Very new browser features] → None are needed. Base UI positions the menu with Floating UI, not CSS anchor positioning.

## Migration Plan

None. There is no data change. The contract change only adds a sort value and lengthens a limit, so existing clients keep working. The studio is local only.
