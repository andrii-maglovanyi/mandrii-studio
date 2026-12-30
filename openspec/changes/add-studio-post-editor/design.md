# Design

## Context

See proposal.md for why. What shapes the approach:

- The API already has every route the editor needs except one detail: `POST /studio/posts` requires `slug` (specs/posts). `PATCH /studio/posts/{id}` changes only the fields sent and refuses a new slug for a published post with 409. `PUT /studio/posts/{id}/tags` replaces the whole list in one transaction, at most 5 distinct slugs. There is no version check, so the last save wins.
- The studio is Next 16 (App Router) with Server Components that call the API through `studio/src/api/posts.ts`, and Server Actions in `studio/src/app/actions.ts` that never return the API's text and call `refresh()` after a change. Components are shadcn/ui on Base UI (`studio/src/components/ui`), with the studio's tokens in `globals.css`.
- The site renders a post with `react-markdown` and `remark-gfm` in `web/src/markdown/post-body.tsx`: raw HTML skipped, headings shifted down one level, images shown as their alt text, unsafe links as text. The site has no prose styles (Tailwind's reset is off in `web/`), so a post shows with the browser's own styles. The studio has the reset on.
- Slugs: the only slug function is `tagSlug` in `api/src/tags/names.ts` (NFKD, marks removed, lowercase, runs of other characters as one hyphen, cut to 100, trimmed). Non-Latin text gives an empty slug.

## Goals / Non-Goals

**Goals:**

- Writing and changing a post from the studio, on a laptop and a phone, with a preview the owner can trust to match the site.
- Nothing lost by accident within the studio: unsaved changes are visible, Save is explicit, and leaving through the studio asks first.
- No new third-party packages beyond the two the site already uses.

**Non-Goals:**

- Guarding the browser's Back button (§8), autosave, local backups.
- A rich-text editor, syntax highlighting in the text area, or a Markdown linter.
- Edit conflicts between tabs.

## Shape brief (Impeccable)

1. **Job and audience.** One person, the owner, writing a blog post or fixing one, at a laptop for longer writing and on a phone for short posts and fixes. Operate mode: the owner completes a task, and the tool should get out of the way of the text.
2. **Outcome and proof.** A post written, saved and published in a few steps, with the status ("Draft", "Published") and the save state ("Unsaved changes", "Saved") always in words. Proof: the preview matches the published page, because it uses the same renderer.
3. **Selected direction.** The incumbent studio world (slate light, zinc dark, hairlines, one orange accent; no new visual language). Structure from the owner's references (2026-12-30): a header with the actions, a wide writing column, a quiet details column. The title is a large frameless field and the body a frameless text area, so the page reads as the post, not a form. The focal point is the text; the only orange is Publish (or Save on a phone) and the current tab.
4. **Scope and boundaries.** Two pages (`/posts/new`, `/posts/{id}`) and two small list changes (title links, New post). The list, its toasts and dialogs stay as they are. Anti-goals: formatting the site can't show (underline, colour, alignment, media), panels of settings the post doesn't have, a toolbar that hides the text.
5. **States and ranges.** Titles from none to 200 characters (Ukrainian and English); bodies from empty to 100 000 characters; 0 to 5 tags. States: new and empty, new with text, saved, unsaved, saving, save failed, field problem, draft, published, published and unsaved, preview, leaving with unsaved changes, post not found, API down.
6. **Interaction and layout.** Laptop (from 1024 px and a content area of at least 52 rem): header (Posts link, `h1`, save note, Save, Publish or Unpublish), then Write/Preview tabs with the toolbar at the right of the same row, sticky under the header; the title; the body; the details column (18 rem) at the right with Status and dates, Slug, Tags. Phone and larger text: one column; header with Posts, Details and Save (the primary action there); the status and save note under it; tabs; the title; the toolbar on its own sticky row of eight 44 px buttons; the body. Details opens the existing bottom Sheet with the details and Publish or Unpublish. Mockups: `mockups/*.png` (§13).
7. **Constraints and open decisions.** Standard controls (Base UI dialog and sheet, native text area and inputs), WCAG 2.2 AA, 44 px touch targets on a phone, English interface, titles and bodies in any language. Nothing left for the builder to invent: copy is in the spec.

## Decisions

### 1. Two routes, one client editor

`studio/src/app/posts/new/page.tsx` and `studio/src/app/posts/[id]/page.tsx` are Server Components. The `[id]` page checks the id against the UUID pattern `posts.ts` already uses (so a malformed id never reaches the API), calls a new `studioApi().getPost(id)`, calls `notFound()` on a 404 and throws on anything else (the 500 page). Both render one client component, `studio/src/editor/editor.tsx`, with `post` (the saved post or `null`) and `now` for the relative dates.

The editor holds the typed values (`title`, `body`, `slug`, `tags`) in state and the saved post as its baseline. "Unsaved changes" is a comparison of the two (a value typed and deleted again is not a change), not a flag set on input.

The title field holds a string; the API's "no title" is `null` and it rejects `""`. One function, `titleValue(field)`, turns the field into the API's value: `""` becomes `null`, anything else stays as typed (only-whitespace is a field problem first, never sent). The comparison and the requests both use it, so an untitled post with an empty field is unchanged, emptying a title sends `title: null`, and a create with an empty field leaves `title` out. The spec's request-body scenarios ("An empty title means no title") pin each case.

Alternative: one route `/posts/[id]` with `new` as a special id. Rejected: `new` would have to be kept out of the UUID check by a special case, and the two pages load differently anyway (one calls the API, one doesn't).

### 2. Created on first save, then a replace

The owner's choice (explore). The first save runs a `createPost` Server Action: `POST /studio/posts` with the body, the title unless empty, and `slug` only when the owner edited it by hand (§9), then `PUT …/tags` when there are tags, then `refresh()`. It returns the new id; the client then calls `router.replace('/posts/{id}')`, so `/posts/new` leaves the history and Back goes to wherever the owner was before.

`/posts/new` and `/posts/[id]` are different route segments, so the editor remounts with the saved post. To lose nothing the owner typed, the fields are read-only while the first save runs (well under a second normally). If the tags request fails after the post was created, the post exists and the editor of `/posts/{id}` opens; the toast names the tags so the owner can add them again ("Saved the post, but not its tags: Go, Rust. Add them again."). That path needs a tag the client checks let through and the API refuses, or the API failing between two requests, so it is rare.

Alternative: create on open (WordPress's auto-draft). Rejected by the owner: an empty draft per visit to New post. Alternative: `history.replaceState` without a remount. Rejected: the router would still hold `/posts/new` as the current page, so `refresh()` would re-render the wrong page.

### 3. Save sends only what changed, then `refresh()`

`savePost(id, changes, tags)` is one Server Action. `changes` holds only the fields that differ from the baseline, and the action sends `PATCH` when it has any and `PUT …/tags` when `tags` is not `undefined`, in that order, then calls `refresh()` when either succeeded. That `refresh()` is what makes Back show the new list and counts ("The list is always current"), as the row actions already do, and it re-renders the editor's own page with the saved post. The action returns the saved post and per-part results (`post`, `tags`), so the client can make the baseline the saved values while keeping anything typed during the save as unsaved.

The two requests are not one transaction. If the change succeeds and the tags fail, the editor shows the body as saved and the tags as unsaved, with a toast (spec "Tags fail to save"). One API route taking both would need a new contract for one rare case.

`PATCH` with only unchanged fields is never sent, so the backlog's "PATCH that changes nothing moves `updatedAt`" item doesn't affect the editor.

Publish and Unpublish reuse the list's actions (`publishPost`, `unpublishPost`), which already call `refresh()`. With unsaved changes the dialog's button reads "Save and publish": it runs `savePost` and only on success the publication action.

### 4. The studio speaks for the API

The new helpers in `studio/src/api/posts.ts` (`getPost`, `createPost`, `updatePost`, `setPostTags`) follow `rowAction`: they check the id, set the 8-second timeout, and return a small result, never the API's text. A 400 is mapped by its `errors[].field` (`title`, `slug`, `body`, `tags`, `tags.N`) to the studio's own messages for that field; a 404 becomes "This post no longer exists."; anything else is the generic toast. A 409 depends on the route, so each helper has its own result:

- `createPost` and `updatePost`: `slug-taken`, shown as "Another post uses this slug." The change route's two 409s (a taken slug, and a slug frozen by publication) can't be told apart without reading the API's `detail`; a frozen slug needs the post to be published in another tab meanwhile, since the editor sends no slug for a published post.
- `setPostTags`: `tag-name-taken` (a tag with the same name exists under another slug, `studio-routes.ts`), shown on the tag field as "A tag with this name exists in another form. Use its exact name." It never reads as a slug problem.

The browser checks every rule the API applies to these fields first (`studio/src/editor/rules.ts`): a title of 1 to 200 code points with a visible character, or empty; a body of at most 100 000 characters; a slug of 1 to 100 characters matching the pattern; no U+0000 in the title, body or a tag name; tag names as §10. Each limit is tested at its first rejected value. So a save from the editor only gets a 400 if the API's rules change without the studio's. A 400 that does arrive is still mapped per field.

A Server Action is a public endpoint, so its input is parsed before anything is sent: `studio/src/editor/action-input.ts` exports pure parsers for the save and create inputs that accept only the known keys, strings (or `null` for the title) within the API's lengths plus a margin, and at most 20 tag strings, and return a refusal for anything else. They are unit-tested with malformed types, unknown keys, oversized strings and arrays, and the actions' tests prove a refused input makes no API request. The API stays the authority on the rules.

### 5. Markdown toolbar: string functions plus `insertText`

`studio/src/editor/markdown-commands.ts` holds pure functions: given the text and the selection, each returns the text to insert, the range it replaces, and the selection after. Bold and Italic wrap the selection (`**…**`, `_…_`) or insert a placeholder word and select it; Heading, lists and Quote prefix each selected line (`# `, `- `, `1. `, `> `). Heading inserts `# `, not `## `: the renderer moves every heading down one level under the page's `h1`, so `#` is the `h2` that comes right under it, and `##` would skip to `h3` (the heading-level problem already in the site's backlog); Code wraps inline, or fences a multi-line selection; Link inserts `[text](https://)` with `text` (or the selection) selected. They are unit-tested with no browser.

The text area applies a command with `document.execCommand('insertText')` after setting the selection, which every current browser supports in a text area and which keeps the browser's own undo (Cmd/Ctrl+Z undoes Bold). `setRangeText` is the fallback when `execCommand` returns `false`; it breaks undo for that step, which is acceptable for a fallback.

Alternative: a code editor (CodeMirror 6, about 150 KB) for undo, keymaps and Markdown highlighting. Rejected: a new dependency for features the owner didn't ask for. MDN marks `execCommand` deprecated and notes that browsers implement it inconsistently; `insertText` in a text area is the one command editors still rely on, because nothing else inserts text with native undo. The e2e suite runs only Chromium, so the apply phase also checks insertion and undo by hand in Safari and records it in `evidence/safari.md`; if a browser ever drops it, the fallback still inserts the text.

### 6. The preview: the site's renderer, loaded on demand

`PostBody` moves unchanged from `web/src/markdown/post-body.tsx` to `packages/post-markdown/src/post-body.tsx` (`@mandrii/post-markdown`), which depends on `react-markdown` 10.1.0 and `remark-gfm` 4.0.1; `web/` drops its own two entries and imports the package. Like `@mandrii/api-client`, which both apps import as TypeScript source with no `transpilePackages` entry, the package ships source and has no build step. The web e2e suite (post page, Markdown test post) proves the move changed nothing.

The studio loads the preview with `next/dynamic` on the first Preview, so the Markdown code is not part of the editor's first load; the Write tab never needs it. The preview renders in the browser from the typed text: no request and no save.

What the preview shows follows the post page: an `h1` with the title, or the untitled date as the site shows it; a line with the publication date for a published post or "Draft", then the tag names; then `PostBody`. Because the studio's reset (Preflight) is on and the site's is off, the preview's descendants get `all: revert-layer` in `globals.css`. That rule must sit inside `@layer base`, the layer Preflight is in: there, `revert-layer` rolls each property back past the whole base layer to the browser's own styles, as on the site, while Tailwind's utilities (a later layer) still apply. Outside any layer it would roll back to the layers below, Preflight included, and do nothing useful. The preview's wrapper also gets the site's `leading-relaxed` (1.625), which `web/src/app/posts/[slug]/page.tsx` puts around `PostBody`. The text and link colours come from the studio's theme, so the preview is readable in dark mode, which the site doesn't have yet. A test compares computed margins, padding, font sizes and line heights of a heading, paragraphs and a list against the same Markdown rendered in a bare page with only the browser's styles and that line height.

An untitled post's preview heading is the date the site would show: a published post's publication date, and otherwise today's London date, the day the post would be published if it were published now. A new post uses today too, which matches the date slug the API would choose. When the site gets its prose styles (backlog), they belong in the package and both apps use them.

Write and Preview are Base UI's `Tabs` (already in `@base-ui/react`): a `tablist` with arrow-key movement, `aria-selected`, and panels named by their tabs. The Write panel stays mounted while Preview shows (`keepMounted`), so going back keeps the cursor and the browser's undo history. The frameless title and body fields carry visible-on-focus styling and the accessible names "Title" and "Body" (`aria-label`, since the design shows no label); a field problem is linked with `aria-describedby` and `aria-invalid`; the save note is a `role="status"` region.

### 7. Unsaved changes: the save note, `beforeunload`, and a link guard

The header (laptop) or the status line (phone) reads "Unsaved changes" with a dot, "Saving…", or "Saved". While unsaved:

- a `beforeunload` listener asks the browser to prompt on reload, close or another address;
- the studio's own links ask first through Next's `Link` `onNavigate`, which runs only for a client navigation (not for a modifier click, another target, an outside address or a download) and can cancel it with `preventDefault()`; this is Next's documented way to block navigation with unsaved form changes. A small `NavigationGuard` context holds whether the editor has unsaved changes and a function that opens the dialog; a `GuardedLink` wrapper reads it, and the rail's section links and the editor's Posts link use it. The editor is the only page that registers a guard, so on other pages the links behave as today. The dialog is "Leave without saving?" ("Your changes to "Plans" will be lost." / Cancel, focused, and Leave); Leave pushes the link's address with the router.

The dialog is the studio's `AlertDialog`, as for Delete, so focus and Escape behave the same.

Alternative: a capture-phase click listener on `document`. Rejected: it reimplements what `onNavigate` already decides (modifier keys, targets, origins) and depends on running before Next's own handler.

### 8. Not guarded: the browser's Back button

The App Router has no way to stop a back or forward navigation: it listens to `popstate`, which can't be cancelled, and `beforeunload` doesn't fire for it. The known workarounds push an extra history entry when the editor becomes unsaved and push it again on `popstate`; they fight the router's own history state and break Back for a moment after saving. So a Back press with unsaved changes loses them. The save note makes the state visible, Cmd/Ctrl+S is one key, and the backlog gets "keep unsaved text in the browser and offer to restore it" as the fix if this ever bites (WordPress's local backup does this).

### 9. Slugs: one shared function, generated by the API, followed in the studio

`tagSlug` moves to `packages/slug/src/slug.ts` (`@mandrii/slug`, no dependencies) as `slugify`, with `dateSlug(date)` beside it: the `Europe/London` day as `30-december-2026` through `Intl.DateTimeFormat('en-GB', { timeZone, day, month: 'long', year })`. `api/src/tags/names.ts` imports `slugify`; its tests prove the tag rules are unchanged.

**API.** `NewPost` makes `slug` optional. Without one, `create` takes `slugify(title)` or, when that is empty, `dateSlug(now)`, cut so that `-` and up to four digits still fit in 100 characters and trimmed of a trailing hyphen. It reads the taken slugs `base` and `base-N` in one query, picks the lowest free suffix (none, then 2, 3, ...), and inserts; a unique violation on that insert (another create took it in between) repeats the step, at most five times, then 409. A slug sent by the client is inserted as it is, as today. The date slug is defined as the London date on which the API received the request (`new Date()` when the handler runs), not the stored creation day: `created_at` comes from the database a few milliseconds later, and the two can differ across midnight. The spec says "the date on which the API received the request", so that difference is allowed. Reading one database timestamp for both would need the insert to take its timestamps from the API, which the timestamp rules (database clock) don't want.

Alternative: generate in the studio and retry on 409. Rejected: only the database knows which slugs are taken, a retry loop across the network is slower, and every future client would need the same loop.

**Studio.** For a draft, the slug "follows" the title while it is the slug the title would give: on load, it follows when the saved slug is `slugify(title)` or `dateSlug(createdAt)`, either with an optional `-N` suffix (Ghost uses the same test for drafts). Typing in the slug field stops it.

- **Existing draft:** while it follows, typing in the title sets the slug to `slugify(title)` when that is not empty, and that value is sent on save. When the title gives no slug (cleared, or Ukrainian), the slug stays as it is. A suffixed slug (`plans-2`) follows the title again once the title changes, without the suffix; if that slug is taken the save says so, and the owner edits it.
- **New post:** the field shows `slugify(title)` as a preview with the hint "Set when you first save. A number is added if it's taken.", and the studio sends no slug, so the API makes the final one (maybe `-2`), which the field shows after the save. When the title gives no slug (for example "Hello" replaced by "Київ"), the preview is cleared, not kept from the earlier title, and the hint reads "A date slug is chosen when you first save." So what the field shows never differs from what the API will be asked to do. Editing the slug by hand makes it a value that is sent.

### 10. Tags field

`studio/src/editor/tags-field.tsx`: the chips, each with a remove button ("Remove tag Go"), then a text input labelled "Add a tag". Enter or a comma adds the trimmed name; Backspace in an empty input focuses the last chip's remove button rather than deleting it (deleting with one key is easy to do by accident). The checks run before adding: no U+0000, the API's normalisation (`normalizeTagName`, shared through `@mandrii/slug`), at most 50 code points, a non-empty `slugify`, no slug already listed, at most 5. Messages are in the spec.

### 11. Layout by the content's width

The editor page's `<main>` is a named container, like the list's. The two-column layout needs the writing column (34 rem: comfortable lines of 65 to 75 characters) plus the details (18 rem): 52 rem. It shows the laptop layout only when both hold: the window is at least `lg` (1024 px) and the container is at least 52 rem (the spec states both). Otherwise it shows the one-column layout. At 1024 px and default text the content is about 59 rem, so it fits; at 200% text it is about 27 rem, so it gets the phone layout, as the list does (`mockups/zoom-1024-light.png`).

The body is a text area that grows with its content (`field-sizing: content`, with a `min-height`; supported by Chromium 123+, Firefox 152+ and Safari 26.2+ per caniuse, 2026-12-30; an older browser keeps a fixed height with its own scroll), so the page scrolls, not a box inside it. The tab row (laptop) or the tools row (phone) is `sticky` under the header.

### 12. List changes

- The title (or untitled date) becomes a `next/link` to `/posts/{id}`, styled as now plus an underline on hover and the focus ring. The row's height doesn't change ("Table rows have one height"). No Edit item joins the row menu: the title is the way in, as in Ghost and Linear.
- **New post**: `PageTitle` gets an `action` slot. On a laptop it holds the studio's `Button` rendered as a link (Base UI's `render` prop) with the primary colours: white on `#c2410c` (5.18:1) in light, `#18181b` on `#fb923c` in dark. On a phone it is a 44 px link with the `Plus` icon on `accent-fill` (`#ea580c`, 3.56:1 for the icon, above the 3:1 non-text minimum), named "New post", before the Theme button (`mockups/list-phone-light.png`). It moves to the bottom bar when that arrives.
- The rail marks Posts with `aria-current="page"` on `/` and `aria-current="true"` under `/posts/`, where the page is not the section's own page. `sections.ts` gets a `matches(pathname)` per section. Its links become `GuardedLink`s (§7).
- The list page stores its own address (path and query) in `sessionStorage` on every render; the editor's Posts link reads it and uses it only if it parses as a path on this origin whose pathname is `/` (spec "Back to the list"). Otherwise `/`.

### 13. Mockups

`mockups/editor.html`, rendered by `mockups/shoot.mjs` (run from `studio/` for its Playwright): `list-light` and `list-phone-light` (New post), `editor-light` and `editor-dark` (an unsaved draft, Bold hovered, a selection), `editor-published-light` (read-only slug, Unpublish), `preview-light`, `new-light` (an empty new post, Save and Publish off), `leave-dark` (the dialog, Cancel focused), `phone-light` and `phone-dark`, `phone-details-light` (the Details sheet), `zoom-1024-light` (1024 px at 200% text). They are pictures for review; the built pages are checked against them in the audit.

## Risks / Trade-offs

- [Back with unsaved changes loses them] → visible save note, Cmd/Ctrl+S, the link guard for the studio's own links, a backlog line for a local backup (§8).
- [Two tabs on one post: the last save wins] → backlog item for ETag / If-Match stays; the owner is one person.
- [Change and tags are two requests] → partial success is shown as such and nothing is lost (§3).
- [`execCommand` is deprecated and only Chromium runs in CI] → fallback to `setRangeText` without undo for that step, and a recorded Safari check (§5).
- [The preview's colours are the studio's, not the site's] → the structure and the browser's spacing match; colours follow the site once it has a design.
- [Slug follow heuristic misreads a hand-made slug that happens to equal the title's] → then it follows, which is what it would have produced anyway; editing it stops it.
- [First-load JavaScript grows] → the preview is loaded on demand; the editor's first load is measured and recorded in the studio README, as the list's was.

## Migration Plan

No database migration. `slug` becoming optional is backwards compatible: clients that send it get the same result. The studio is the only client. Rollback is reverting the change; posts created with generated slugs stay valid.
