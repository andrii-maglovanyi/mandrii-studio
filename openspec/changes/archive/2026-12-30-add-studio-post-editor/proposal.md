# Proposal

## Why

The studio can list, publish, unpublish and delete posts, but a post can only be written or changed by calling the API by hand. The API routes for creating and changing a post and its tags already exist (`api/openapi.yaml`), so the editor is the missing piece that makes the studio usable for writing. Decisions were agreed with the owner in explore on 2026-12-30.

## What Changes

- **Editor pages.** `/posts/new` and `/posts/{id}` show one editor. A new post is stored on its first save, which creates a draft and replaces the address with `/posts/{id}` (no extra history entry). An unknown or malformed id gets the 404 page.
- **Writing.** A title field (optional; empty means no title) and a Markdown text area with a small toolbar (Heading, Bold, Italic, Link, Bulleted list, Numbered list, Quote, Code) and Cmd/Ctrl+B, I and K. Write and Preview tabs (a real tab list); the preview renders the body with the public site's own renderer and the page's spacing, so it matches the published page.
- **Saving.** An explicit Save button and Cmd/Ctrl+S, no autosave. Save sends only what changed. Problems are shown next to their field in the studio's own words, never the API's. A warning before leaving with unsaved changes: the browser's own prompt for reload, close and outside addresses, and a dialog (Cancel focused) for the studio's own links.
- **Publish and Unpublish in the editor**, with the list's confirmation dialogs. With unsaved changes the confirm button reads "Save and publish" or "Save and unpublish", and saves first.
- **Slug.** Shown in the post's details. While a draft's slug has not been edited by hand, it follows the title as the owner types; on a new post that is a preview, and the API sets the final slug on the first save. A published post's slug is read-only, with "Unpublish to change the slug" (the API already refuses the change).
- **Tags.** In the post's details: type a name and press Enter or a comma to add it, × to remove it, at most 5, with the API's name rules checked before saving.
- **Layout.** From 1024 CSS pixels, when the content area is at least 52 rem: a header with the actions, the writing column, and a column for the details (status and dates, slug, tags). Otherwise (a phone, or larger text): one column designed for the phone, with a Details sheet holding the details and Publish or Unpublish.
- **The list.** Each title (or untitled date) links to `/posts/{id}`. A "New post" button: on a laptop the orange primary button at the right of the heading row; on a phone a 44 px orange "+" button named "New post" in the title row, until the bottom bar arrives with the studio's second section. The list stays current after a save: going Back never shows the list from before it.
- **API: generated slugs.** `slug` becomes optional in `POST /studio/posts`. Left out, the API makes it from the title, or from the London date of the request (`30-december-2026`) when the title has no ASCII letter or digit or the post has none, and adds `-2`, `-3`, ... when it is taken. A slug sent by the client is still checked and gets 409 when taken.
- **Shared code.** The site's Markdown renderer moves to a workspace package used by `web/` and the studio, and the slug function moves from `api/` to a workspace package used by `api/` and the studio. Neither move changes the site's or the API's behaviour.
- **Backlog.** The finished "Studio roadmap" item goes; its "ideas to weigh" become their own lines (featured image, excerpt and meta description, an "idea" status, a "needs update" view, where each post was cross-posted). Done items for the editor are removed when their tasks are.

Out of scope:

- Autosave, local backups of unsaved text, and guarding the browser's own Back button (Next's App Router can't block it; design.md §8).
- A visual (WYSIWYG) editor, split preview, images in posts, and Markdown features the site doesn't render.
- Suggestions from existing tags (needs `GET /studio/tags`, in the backlog), and transliteration of non-Latin titles and tag names.
- Delete from the editor (the list has it), an Edit item in the row menu (the title is the link), and the bottom navigation bar.
- "Suggest a title" with the Studio AI service, excerpt, meta description, featured image, an "idea" status, cross-posting.
- Edit conflicts between two tabs (ETag / If-Match, in the backlog).
- Readable wrong-type messages from the API (the studio checks types itself and never shows the API's text); the backlog item stays for its own change.
- The minimatch advisory, the old mockups' `location.search` check, studio e2e speed, and the P3s in `docs/backlog.md`.

## Capabilities

### New Capabilities

- `studio-editor`: the studio's post editor: its pages, fields, Markdown toolbar and preview, slug and tags, saving, unsaved-changes warning, publishing from the editor, and its laptop and phone layouts.

### Modified Capabilities

- `posts`: "Create a draft post" makes `slug` optional; a new requirement says how the API generates one.
- `api-errors`: "Validation errors list each invalid field" changes its empty-object example (only `body` is missing now).
- `studio-site`: titles link to the editor ("The post list shows every post"), the 404 page no longer covers `/posts/{id}` ("404 and error pages"), "The list is always current" covers saves, "Studio navigation" marks Posts on the editor pages and allows the New post button on a phone, and a new "New post button" requirement.

## Impact

- API: `api/src/posts/schemas.ts`, `studio-routes.ts`, `postgres-store.ts` and `store.ts` (slug generation), `api/src/tags/names.ts` (uses the shared slug function), `api/openapi.yaml` and `packages/api-client` (regenerated), `api/README.md`. No migration.
- New workspace packages: `packages/slug` (`@mandrii/slug`, no dependencies) and `packages/post-markdown` (`@mandrii/post-markdown`, holding `react-markdown` 10.1.0 and `remark-gfm` 4.0.1, which move there from `web/`). Approved by the owner on 2026-12-30.
- Web: `web/src/markdown/post-body.tsx` moves to the package; `web/src/app/posts/[slug]/page.tsx` imports it.
- Studio: new `studio/src/app/posts/new/page.tsx`, `studio/src/app/posts/[id]/page.tsx` and the editor's components under `studio/src/editor/`; `actions.ts` (save actions), `studio/src/api/posts.ts` (get, create, update, set tags), `post-list.tsx`, `page.tsx` and `page-title.tsx` (title links, New post), `rail.tsx` (Posts current on the editor pages), the fake API (`studio/e2e/fake-api.ts`) and new e2e tests. The first-load JavaScript of the editor is measured and recorded in the studio README.
