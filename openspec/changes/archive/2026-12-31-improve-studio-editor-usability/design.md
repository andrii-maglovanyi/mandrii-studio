# Design

## Context

See proposal.md for why. What shapes the approach:

- The editor is one client component, `studio/src/editor/editor.tsx`, with `editor-header.tsx` (laptop header, phone header and Details sheet, the publication and leave dialogs), `post-details.tsx` (status, slug, tags; rendered twice, in the laptop column and in the sheet) and `tags-field.tsx`, whose typed text lives in its own state today, so the editor can't see it.
- The save state is three flags (`saving`, `publishing`, `creating`) plus `asking` and `leaving`. Refactoring them into one value stays in the backlog; the changes below add one ref for a held link.
- `problemProps()` (`field-problem.tsx`) makes a problem a field's only `aria-describedby`, and `FieldProblem` renders nothing until there is a problem, so it can't be a live region.
- Server Actions (`studio/src/app/actions.ts`) call `refresh()` after a change, but not after the editor's actions find a post gone, because `refresh()` would replace the open editor with its 404 page (§9).
- `PUT /studio/posts/{id}/publication` answers 200 with the post; `DELETE` answers 204. `studioApi().publishPost` (`studio/src/api/posts.ts`) discards the body, and the editor makes the dates with `new Date()` (`publishedAs`).
- Tailwind 4.3: the `hover:` variant applies only under `@media (hover: hover)`, so a hover fill shouldn't stick after a tap on a touch screen. The browser's tap highlight is restored on purpose (`globals.css`, `e2e/styles.test.ts`).
- Studio e2e runs against the prebuilt `studio/.next`, with the fake API's `__hold`/`__release`, `__fail` and `__delete` controls (`studio/e2e/fake-api.ts`).

## Goals / Non-Goals

**Goals:**

- No change of place or meaning for a button the owner clicks by habit.
- Publish reachable in one tap on a phone.
- Nothing typed is lost or ignored without a sign, including the tag field and a link followed during a save.

**Non-Goals:**

- New visual language: the incumbent studio world stays (slate light, zinc dark, hairlines, one orange accent).
- Checking slug uniqueness before a save (needs an API route and a request per key).

## Shape brief (Impeccable)

Operate mode, inside the established studio world; mockups in `mockups/` (§13).

1. **Job and outcome.** The owner writes and publishes, on a laptop or a phone, and trusts the screen. Success: Save is where the hand expects it, Publish is one tap on a phone, and a Publish that can't happen says so before or right after asking.
2. **Direction.** Refinement, not redesign. The laptop header keeps its parts and gets a fixed order, Publish or Unpublish then Save (`headers-light.png`, option A). The phone's line under the header becomes a status row: "Draft · Unsaved changes ... Publish" (`phone-status-light.png`, `phone-status-published-dark.png`). The orange fill marks the main action: on a laptop Publish for a draft and Save for a published post; on a phone Save always, with Publish in the primary text colour and Unpublish in the text colour.
3. **States.** Draft and published; unsaved, saved (Save inactive: muted fill, `phone-saved-light.png`), saving or publishing (both actions off, `phone-busy-light.png`); a field problem found before the dialog (`precheck-light.png`) or after it (`not-published-light.png`); 375 px, 320 px (`phone-320-light.png`) and 200% text (`phone-zoom-light.png`: the actions wrap to the right, Publish onto its own line).
4. **Anti-goals.** A third button in the phone header, a border around the frameless title, hiding the browser's tap feedback, any new colour.
5. **Constraints.** 44 px targets on a phone (the 320 px toolbar is the noted exception), WCAG 2.2 AA, polite announcements only, no new dependency.

## Decisions

### 1. Save is always last (option A)

The header's buttons are Publish or Unpublish, then Save, for both states; only the fill moves. Save is anchored to the header's right edge, so the width difference between "Publish" and "Unpublish" can't move it, and the laptop matches the phone, where Save is already at the right edge.

- B (Save always first) keeps today's draft header, but Save's position then depends on the publication button's width, and Unpublish takes the far-right corner, the spot of a habitual primary click. Fixing B needs a fixed button width that has to fit "Unpublish" at 200% text.
- Moving Unpublish out of the header (as WordPress's "Switch to draft") was not asked for and would change the list-like dialog flow.

The swap today is two `order-*` classes on the same two elements; they go, and the elements are written in the new order.

### 2. Phone: Publish in the status row

The status row (`editor-header.tsx`, the `<p>` under the phone bar) becomes a flex row of the status, the note, and a 44 px Publish or Unpublish button at its right (`ml-auto`, wraps under at 200% text). It stays inside `<header>`, so the existing ResizeObserver measure (`--editor-header`) keeps the phone toolbar directly below it. The sheet's Publish button goes, so the action lives in one place. `onAsk(kind, from)` gets `'status'` in place of `'sheet'`, and the dialog returns focus to the status-row button (`publicationButton` is split into a laptop and a phone ref; only one is visible).

Alternatives (mockups kept): "Details & publish" adds no element but keeps two taps and wraps at 200%; Publish in the header crowds three buttons into the bar.

### 3. One synchronous "prepare save" step

A pure function in `studio/src/editor/prepare-save.ts`:

`prepareSave(values, tagDraft, { checkSlug }) -> { values, tagDraft, problems }`

1. Check the typed tag with `addTag()` (`rules.ts`). Added: the returned values hold it and the draft is `''`. Duplicate: values unchanged, draft `''`. Empty or only spaces: values unchanged, draft `''`, no problem. Sixth tag: draft `''`, `problems.tags` set. Other refusal: draft kept, `problems.tags` set.
2. Then the other fields' checks (`problemsOf`, moved here), on the prepared values. `checkSlug` is the caller's rule, unchanged from today: true only when the slug will be sent, so never for a new post's preview slug (which may be empty), a published post's frozen slug, or an unchanged slug.

`save()`, Cmd/Ctrl+S and the Publish or Unpublish press call it first and act on what it returns; nothing reads React state right after setting it. With problems: show them (`showProblems`, which opens the sheet at the field on a phone) and stop. Without: the prepared values are committed (`setValues`, draft cleared) and the save sends the prepared values, not `values` from the render. For Publish the dialog opens after the commit, so its "Save and publish" label sees the added tag.

When preparing drops a typed duplicate and nothing else differs, Save returns at once without a Server Action call.

The tag draft moves up into the editor: `TagsField` takes `draft` and `onDraftChange`, and its own refusal becomes the editor's `problems.tags`. This also makes the laptop column and the sheet, two `PostDetails`, share one draft. "Unsaved changes" and the leave guard count `tagDraft.trim() !== ''`; a new post with only a typed tag can be saved.

Considered: adding the tag on blur (Angular Material's `addOnBlur`). It misses Cmd/Ctrl+S, which doesn't blur, and races the click on a Save that becomes enabled by the blur.

### 4. Refusals after the dialog: "Not published" toasts

The dialog already closes on confirm. When the save before a publication fails, its field problems, if any, are shown and the first takes focus as for Save (`showProblems`); a timeout or 500 has no field, so focus stays where the dialog returned it. Every failure's toast names the outcome first:

- field problems: `Not published: fix the slug, then publish.`, with the fields in `problemOrder` (`the title`, `the body`, `the slug`, `the tags`) joined with "and";
- a failed request: `Not published: couldn't save the post. Try again.` or `… the tags …`;
- Unpublish: `Still published: …` with the same endings;
- a post gone: `This post no longer exists.`, unchanged.

Three or more fields are listed with commas and a final "and". A plain Save keeps today's toasts. The checks before the dialog (§3) catch every local rule, so these toasts are for what only the API knows: a taken slug, a tag clash, a failed or lost request.

### 5. A link followed during a save is held

The leave check (`useNavigationGuard`) gets one more case: while an existing post is saving, the first studio link is held in a ref (`{ href, from }`) and the check returns `false`; later links return `false` and are ignored. When `saving` turns false, an effect resolves the hold: nothing unsaved (the tag draft included) means the guard is cleared and `router.push(href)`; otherwise `setLeaving(held)` opens the ordinary dialog, which then states the truth ("will be lost"). The save's own toast still shows on failure.

A publication change needs no hold of its own: Next's router waits for a running Server Action before it navigates, so a link followed during the publication request opens the list after it (checked by an e2e test, which stays green without a hold in the editor).

Modifier and middle clicks never reach the check (Next's `Link` calls `onNavigate` only for same-tab navigation), and Back and reload keep today's behaviour (`beforeunload`, design §8 of add-studio-post-editor). A new post's first save keeps today's rule, links doing nothing until its editor opens.

Rewording the dialog for the saving case was the lighter alternative; waiting answers the question the owner actually has (did it save?) and never shows a dialog that may be wrong a moment later.

### 6. Slug checked on leaving the field

The slug input gets `onBlur`: when a save would send the slug (the rule Save uses: it differs from the saved slug, the post isn't published, and it isn't a new post's followed preview; so a new post's empty slug isn't checked), the editor runs `slugProblem()` and shows the result. A flag, `slugLive`, is set whenever a local format problem is shown for the slug, whether found on blur, by Save (Cmd/Ctrl+S doesn't blur) or by the check before a dialog. It makes each later edit check again (showing the new problem or clearing it) instead of clearing, and turns off once the slug is valid, or when a save finds no slug problem. A taken-slug problem from the API never sets it. A taken-slug problem from the API clears on any edit, as today. This is "reward early, punish late" (Mihael Konjević, "Inline validation in forms: designing the experience", 2017): no error while typing a fresh value, an immediate all-clear while fixing one. No request is made: uniqueness needs an API route and a request per key, which the studio doesn't need for one owner.

### 7. Hints and problems in the accessibility tree

`problemProps(problem, problemId, hintId?)` returns `aria-describedby="<hintId> <problemId>"` (an ID list, per WAI-ARIA 1.2), only the hint's when valid, only the problem's for a field without a hint. The slug and tag hints get `useId()` ids. `FieldProblem` becomes an always-rendered `<div aria-live="polite">` holding the `<p id>` when there is a problem, so a problem that appears while focus stays in the field (the sixth tag) is announced. `role="alert"` is avoided: assertive interruptions are for urgent messages, and these follow the owner's own action.

Hints get `text-pretty` (`text-wrap: pretty`), which avoids a lone last word where supported and is ignored elsewhere.

### 8. Dates from the API

`studioApi().publishPost` gets an editor variant that returns `{ ok: true, post }` when the 200 body passes `isPost`, else `{ ok: true, post: null }`. `unpublishFromEditor` calls `unpublishPost`, then `getPost`, and returns `{ ok: true, post: Post | null }`; the read's failure never turns the unpublish into a failure. It calls `refresh()` only after a read that worked: the route's render reads the post again and throws when the API can't answer, which would replace the editor with the error page (code review). The editor sets `savedPost` to the returned post; with `null` it changes only the status and keeps the dates, and the info toast reads `Unpublished "Hello", but its details couldn't be refreshed. Reload to update them.`, or for a publish whose 200 body isn't a post, `Published "Plans", but …` (specs/studio-editor "Dates after a publication change come from the API"). `publishedAs()` and its clock go.

Changing `DELETE …/publication` to return the post is an API change, out of scope; one more local `GET` costs little.

### 9. Not done: the list after a post is gone

Backlog line 109 (Back can show a row the editor found deleted) stays deferred. Next's documentation says `revalidatePath` in a Server Function updates the UI immediately only when viewing the affected path, but the installed Next 16.5.3 marks every revalidation as affecting the current page (`next/dist/server/web/spec-extension/revalidate.js`, "TODO: only revalidate if the path matches"), and the action handler then renders the current route (`next/dist/server/app-render/action-handler.js`). The current route is the deleted post's editor, so it would render 404, as `refresh()` does. The remaining options, a route handler that invalidates the list or a client-side stale-list flag, add machinery for a rare cross-tab case. The backlog line gets this reason.

### 10. Preview dates

`PostPreview` gets the post's `publishedAt` whatever its status (the API keeps it on unpublish, and publishing again reuses it) and a `published` flag. The untitled heading is `publishedAt ?? today`. For an untitled post the line under the heading has no date, as on the site (`web/src/app/posts/[slug]/page.tsx`): tags only when published, `Draft · tags` for a draft.

### 11. Heading on a heading

`heading` becomes its own line command: a line starting with `#{1,6}` and a space or tab has that marker replaced with `# `; any other line gets `# ` in front, as today. The selection moves by the length difference. A heading-level cycle (`#` to `##`) was not wanted.

### 12. Small fixes

- **Dialog wording.** The dialog keeps the last non-null `asking` and its "Save and …" flag, so it reads the closing action, and its label, until it unmounts. A ref stops a second Confirm during the close from starting a second publication.
- **Inactive Save.** The editor's filled Save gets `disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100` through its `className`; the shared `Button` is unchanged. The outline Save keeps the faded look.
- **Sixth tag by Enter** clears the field (part of §3's rules).
- **Toolbar tap.** First reproduce it in a touch-emulated Playwright context (`hasTouch`, `isMobile`): tap a toolbar button and read its computed background and outline afterwards. Only a reproduced cause is fixed, for that state only; `-webkit-tap-highlight-color: revert` and its test stay. If it doesn't reproduce (likely, given Tailwind's hover media query; the reviewer probably used a mouse at phone width), that is recorded in `evidence/` and nothing changes.

### 13. Mockups

`mockups/usability.html` (styles from add-studio-post-editor's mockups in `base.css`), rendered by `mockups/shoot.mjs` from `studio/`: `headers-light` (today, A and B, draft and published), `phone-status-light`, `phone-status-published-dark`, `phone-saved-light`, `phone-busy-light`, `phone-320-light`, `phone-zoom-light`, the rejected `phone-rename-light`, `phone-rename-sheet-light` and `phone-header-light`, `precheck-light` and `not-published-light`. They are pictures for review; the built pages are checked against them in the audit.

## Risks / Trade-offs

- [A problem shown with a focus move is read twice: as the field's description and by the live region] → both polite, so they queue rather than interrupt; checked in the audit.
- [A held link looks dead for the save's duration] → the note reads "Saving…"; local saves take well under a second.
- [The status row adds 16 px under the phone header] → it now carries an action, and the bar itself is unchanged.
- [The tag draft shared by two `PostDetails`] → only one is visible at a time; tests run at both widths.
- [320 px toolbar buttons are 38 px wide] → above WCAG 2.5.8's 24 px; backlog P3.

## Migration Plan

Studio only; no data or API change. Rollback is reverting the change.
