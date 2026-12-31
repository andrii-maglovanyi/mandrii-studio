# Proposal

## Why

The usability review, the Impeccable audit and three code reviews of add-studio-post-editor left editor problems in `docs/backlog.md` (lines 88-111). Three are usability P2s that cost the owner a wrong click or a guess: Save changes places after publishing, the phone hides Publish in the Details sheet, and "Save and publish" with an invalid slug fails with no clear message. The rest are small correctness and accessibility gaps in the same files. Decisions were agreed with the owner in explore on 2026-12-31.

## What Changes

- **Save in one place.** On a laptop Save is always the last header button, with Publish or Unpublish before it. The orange fill marks the state's main action as today: Publish for a draft, Save for a published post. On a phone Save stays the filled orange button at the right of the header.
- **Publish on the phone.** The line under the phone header becomes a status row: the status, the save note and a Publish or Unpublish button (44 px). The Details sheet no longer holds Publish.
- **Publish checks first.** Publish runs the browser's field checks, a typed tag included, before the dialog opens; a problem shows under its field and no dialog opens. When the save after confirming fails (a taken slug, a tag clash, a failed request), nothing is published, the dialog closes, a field the API named takes focus, and a "Not published: …" toast says what happened.
- **A typed tag counts.** Text in the tag field counts as an unsaved change, and Save, Cmd/Ctrl+S and Publish add it first by the same rules. A duplicate or text of only spaces is dropped; a sixth tag or an invalid name stops the save and shows why. After the 5-tag message the field is cleared.
- **Leaving during a save waits for it.** A studio link followed while a save runs waits for the save; afterwards it leaves if nothing is unsaved, else the ordinary leave dialog opens.
- **Slug format checked on leaving the field**, in the browser only, and again on each edit while a problem shows. Uniqueness is still checked only by saving.
- **Accessibility.** The slug and tag hints describe their fields together with any problem; field problems are announced politely.
- **Dates from the API.** After Publish the editor shows the post the API returned; after Unpublish it reads the post again. If there is no readable post, the change still counts as done.
- **Preview dates.** An untitled published post's date shows once, as on the site; a previously published untitled draft is headed by its first-publication date.
- **Heading on a heading** makes it `# ` instead of adding a second marker.
- **Small fixes:** the publication dialog keeps its wording while it closes; a disabled filled Save looks inactive; field hints wrap without a lone last word; a tapped toolbar button keeps no lasting highlight, if that can be reproduced (the browser's own tap highlight stays).
- **Backlog.** The items done here are removed; the stale-list item stays, with why it was deferred. The Preview hint is dropped (not wanted). The 320 px toolbar's 38 px buttons get a P3 line.

Out of scope:

- Readable messages for wrong-type fields from the API, keeping unsaved text in the browser, the create idempotency key.
- The Ukrainian-layout shortcut check (needs a real keyboard), the Firefox `field-sizing` fallback, the slug-follow 95-character edge.
- One `idle | saving | publishing` value for the save state, sharing the tag and slug rules with the API, `refresh()`'s whole-post payload.
- API changes (slug suffix limit, the London date per retry), the site's wide code lines.
- The list after the editor finds a post deleted elsewhere (backlog line 109): in Next 16.5.3 any `revalidatePath` in a Server Action re-renders the current route, which would turn the open editor into its 404 page (design.md §9). A rare cross-tab case, not worth a route handler or a client-side stale-list mechanism here.
- A hover cue on the title (it already has a focus ring), a "formatting shows in Preview" hint.
- Toolbar buttons of 44 px at 320 px (eight do not fit; backlog).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `studio-editor`: "Unsaved changes are announced and guarded" (typed tag, links during a save), "Markdown toolbar" (heading on a heading), "Preview matches the site" (untitled dates), "Tags in the editor" (typed tag on save, cleared after the limit), "Publish and unpublish from the editor" (checks first, "Not published" toasts, dialog wording), "Editor on a laptop" (Save last), "Editor on a phone" (status row, no Publish in the sheet), "Editor fields and tabs are accessible" (hints and live problems); new "Slug format is checked on leaving the field" and "Dates after a publication change come from the API".

## Impact

- Studio: `studio/src/editor/editor.tsx`, `editor-header.tsx`, `post-details.tsx`, `tags-field.tsx`, `field-problem.tsx`, `markdown-commands.ts`, `post-preview.tsx`, new pure `studio/src/editor/prepare-save.ts` and `publication-toasts.ts`; `studio/src/app/actions.ts` and `studio/src/api/posts.ts` (publish returns the post, unpublish reads it again).
- Tests: unit tests beside those files; `studio/e2e/editor-*.test.ts`, `studio/e2e/fake-api.ts` (a failing read after unpublish, an unreadable publish answer).
- Docs: `docs/backlog.md`. No API, database or dependency change.
