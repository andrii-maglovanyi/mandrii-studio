# studio-editor Specification

## Purpose

The studio's post editor: where the owner writes a new post or changes an existing one (title, Markdown body, slug and tags), previews it as the site will show it, saves it, and publishes or unpublishes it, on a laptop and on a phone.

## Requirements

### Requirement: Editor pages
`/posts/new` SHALL show the editor for a new post, with every field empty. `/posts/{id}` SHALL show the editor for that post, loaded from `GET /studio/posts/{id}` on every visit. The page's `h1` SHALL be "New post" or "Edit post", and its document title "New post" or the post's name. An id no post has, or one that is not a UUID, SHALL get the 404 page; the latter SHALL NOT reach the API.

#### Scenario: Open an existing post
- **WHEN** the owner opens `/posts/{id}` for the draft "Plans" with body "Ideas for 2027", slug `plans` and tag "Go"
- **THEN** the studio responds 200, the `h1` is "Edit post", the document title is "Plans · Mandrii Studio", and the fields hold "Plans", "Ideas for 2027", `plans` and "Go"

#### Scenario: New post
- **WHEN** the owner opens `/posts/new`
- **THEN** the `h1` is "New post", the title and body are empty, the post has no tags, and the API has received no create request

#### Scenario: Unknown post
- **WHEN** the owner opens `/posts/{id}` with an id the API answers 404 for
- **THEN** the studio responds 404 with the 404 page

#### Scenario: Malformed id
- **WHEN** the owner opens `/posts/not-a-uuid`
- **THEN** the studio responds 404 with the 404 page and the API has received no request for it

#### Scenario: API fails
- **WHEN** the API answers `GET /studio/posts/{id}` with 500, or doesn't answer within 8 seconds
- **THEN** the studio responds 500 with the error page, which shows nothing from the API's error

### Requirement: A new post is stored on its first save
Nothing SHALL be stored until the owner saves. The first save SHALL create a draft with the title, body and tags entered, then replace the address with `/posts/{id}` without adding a history entry, and show that post's editor. The fields SHALL be read-only while it runs. Save and Publish SHALL be unavailable on `/posts/new` until a field holds something.

#### Scenario: First save
- **WHEN** the owner, on `/posts/new`, types the title "Sea walk" and the body "Cold and bright." and saves
- **THEN** the API receives one create request with that title and body and no slug, the address becomes `/posts/{id}` of the new post, the status reads "Draft", and going Back leaves the editor instead of returning to `/posts/new`

#### Scenario: Leaving an empty new post
- **WHEN** the owner opens `/posts/new` and follows the "Posts" link without typing
- **THEN** the list is shown with no warning and the API has received no create request

#### Scenario: Nothing typed yet
- **WHEN** the owner opens `/posts/new`
- **THEN** Save and Publish are disabled and Cmd/Ctrl+S sends nothing

#### Scenario: Tags fail on the first save
- **WHEN** the owner saves a new post with the tags "Go" and "Rust", the API creates the post and answers the tags request with 500
- **THEN** the address becomes `/posts/{id}`, and a toast reads "Saved the post, but not its tags: Go, Rust. Add them again."

#### Scenario: First save fails
- **WHEN** the owner saves a new post and the API answers the create request with 500
- **THEN** the address stays `/posts/new`, every typed value is kept, and a toast reads "Couldn't save the post. Try again."

### Requirement: Save sends only what changed
Saving an existing post SHALL send one change request holding only the title, body and slug values that differ from the saved post, and a tags request only when the tags differ. With nothing changed, Save SHALL be disabled. After a successful save the editor SHALL show the saved values and read "Saved". Cmd/Ctrl+S SHALL save, in any field, instead of opening the browser's save dialog.

#### Scenario: Only the body changed
- **WHEN** the owner changes the body of "Plans" and presses Save
- **THEN** the API receives one change request whose body holds only `body`, and no tags request, and the editor reads "Saved"

#### Scenario: Only tags changed
- **WHEN** the owner adds the tag "Rust" to "Plans" and presses Cmd+S
- **THEN** the API receives one tags request with the full list and no change request, and the browser's save dialog doesn't open

#### Scenario: Nothing changed
- **WHEN** the owner opens "Plans" and changes nothing, or types a letter and deletes it again
- **THEN** the Save button is disabled and the editor reads "Saved"

#### Scenario: Save in progress
- **WHEN** the owner presses Save and the API hasn't answered yet
- **THEN** the button reads "Saving…", is disabled, and a second Cmd/Ctrl+S sends nothing

#### Scenario: Typing while saving
- **WHEN** the owner types in the body after pressing Save and before the API answers
- **THEN** once the save succeeds, the new typing is kept and counts as an unsaved change

### Requirement: An empty title means no title
An empty title field SHALL mean the post has no title: a create SHALL leave `title` out, and a change that empties the title of a titled post SHALL send `title` null. A title of only whitespace SHALL stay a field problem ("Save problems are shown in the studio's words"), never be sent.

#### Scenario: New post with only a body
- **WHEN** the owner, on `/posts/new`, types only the body "Cold and bright." and saves
- **THEN** the create request's body is exactly `{"body":"Cold and bright."}`

#### Scenario: Clear the title
- **WHEN** the owner empties the title of "Plans" and saves
- **THEN** the change request's body is exactly `{"title":null}`, and the post is shown as untitled

#### Scenario: Add a title to an untitled post
- **WHEN** the owner types "Sea walk" as the title of an untitled draft and saves
- **THEN** the change request's body is exactly `{"title":"Sea walk"}`, together with the new `slug` only if the slug follows the title

### Requirement: Save problems are shown in the studio's words
Before sending, the studio SHALL check the API's field rules and show each problem under its field, and SHALL NOT send. A rejected save SHALL keep every value. A taken slug SHALL read "Another post uses this slug.", a post deleted meanwhile "This post no longer exists.", an ended session the signed-out toast of studio-sign-in, and any other failure a toast "Couldn't save the post. Try again." No message SHALL contain text from the API.

#### Scenario: Title too long
- **WHEN** the owner types a title of 201 characters and saves
- **THEN** the title field shows "Use at most 200 characters." and the API receives no request

#### Scenario: Body too long
- **WHEN** the body holds 100 001 characters and the owner saves
- **THEN** the body shows "Use at most 100 000 characters." and the API receives no request

#### Scenario: Title of only spaces
- **WHEN** the owner types three spaces as the title and saves
- **THEN** the title field shows "Add a visible character, or leave the title empty." and the API receives no request

#### Scenario: Slug too long
- **WHEN** the owner types a slug of 101 characters and saves
- **THEN** the slug field shows "Use at most 100 characters." and the API receives no request

#### Scenario: NUL character
- **WHEN** the title, the body or a tag name holds the character U+0000 and the owner saves or adds the tag
- **THEN** that field shows "Remove the NUL character (U+0000)." and the API receives no request

#### Scenario: Slug taken
- **WHEN** the owner changes the slug to `hello`, which another post has, and saves
- **THEN** the API answers 409, the slug field shows "Another post uses this slug.", and every value is kept as typed

#### Scenario: Post deleted meanwhile
- **WHEN** the owner saves a post the API answers 404 for
- **THEN** a toast reads "This post no longer exists." and the values are kept so the owner can copy them

#### Scenario: Error details stay hidden
- **WHEN** a save fails and the API's problem has a `detail`
- **THEN** nothing on the page contains that `detail`

#### Scenario: Session ended
- **WHEN** the owner saves and the API answers 401
- **THEN** the toast reads "You're signed out. Sign in, then try again.", not "Couldn't save the post. Try again.", and every value is kept

### Requirement: Unsaved changes are announced and guarded
While a value differs from the saved post, or the tag field holds text other than spaces that isn't added, the editor SHALL read "Unsaved changes". Reloading, closing the tab or opening another address SHALL get the browser's leave prompt. Following a studio link SHALL open a dialog "Leave without saving?" whose buttons are "Cancel", focused, and "Leave"; Cancel or Escape SHALL keep the owner in the editor with every value.

#### Scenario: Leave by a studio link
- **WHEN** the owner changes the title of "Plans" and follows the "Posts" link
- **THEN** a dialog titled "Leave without saving?" opens with Cancel focused, and Leave shows the list

#### Scenario: Cancel keeps the changes
- **WHEN** the dialog is open and the owner presses Escape
- **THEN** the dialog closes, the editor shows the changed title, and focus is back on the "Posts" link

#### Scenario: Reload
- **WHEN** the owner changes the body and reloads the page
- **THEN** the browser asks before leaving

#### Scenario: No changes
- **WHEN** the owner opens "Plans", changes nothing and follows the "Posts" link
- **THEN** the list is shown with no dialog and no browser prompt

#### Scenario: A typed tag is an unsaved change
- **WHEN** the owner types "Rust" in the tag field of "Plans" without pressing Enter, and follows the "Posts" link
- **THEN** the editor reads "Unsaved changes" and the "Leave without saving?" dialog opens

### Requirement: Markdown toolbar
Above the body the editor SHALL offer Heading, Bold, Italic, Link, Bulleted list, Numbered list, Quote and Code, each a button with an accessible name. Each SHALL insert its Markdown around the selection, or at the cursor with nothing selected, keep focus in the body, and leave the cursor where typing continues. Cmd/Ctrl+B, I and K SHALL do the same as Bold, Italic and Link. Heading on a line that already starts with a heading marker (`#` to `######` and a space) SHALL make that marker `# `.

#### Scenario: Bold a selection
- **WHEN** the owner selects "bright" in "Cold and bright." and presses Bold
- **THEN** the body reads "Cold and **bright**.", focus stays in the body, and "bright" is still selected

#### Scenario: Link with nothing selected
- **WHEN** the cursor is at the end of the body and the owner presses Cmd+K
- **THEN** `[text](https://)` is inserted with "text" selected

#### Scenario: List on several lines
- **WHEN** the owner selects two lines and presses Bulleted list
- **THEN** each line starts with `- `

#### Scenario: Heading under the page title
- **WHEN** the owner presses Heading on the line "Writing" and chooses Preview
- **THEN** the body reads "# Writing" and the preview shows it as an `h2`, the level right under the page's `h1`

#### Scenario: Heading on a heading
- **WHEN** the owner presses Heading on the line "## Writing", and then again
- **THEN** the line reads "# Writing" both times, never "# ## Writing" or "# # Writing"

#### Scenario: Undo
- **WHEN** the owner presses Bold and then Cmd/Ctrl+Z
- **THEN** the body is as it was before Bold
- **AND** in WebKit (Safari) the same undo may also remove what was typed just before Bold, because WebKit merges the two into one undo step

### Requirement: Preview matches the site
Preview SHALL show the title as the page heading (untitled: the post's publication date if it was ever published, else today's London date), then the body as the public post page renders it: the same Markdown rules, raw HTML dropped, headings one level down, images as alt text, unsafe links as text, with the page's browser-default spacing and line height. An untitled post's date SHALL NOT be repeated under the heading, as on the site. Preview SHALL NOT change the saved post.

#### Scenario: Preview the body
- **WHEN** the body is "# Day one\n\nA **bold** start.\n\n<script>alert(1)</script>\n\nhi <b>loud</b> end\n\n![The sea](sea.jpg)" and the owner chooses Preview
- **THEN** the preview shows an `h2` "Day one", a paragraph with "bold" in `strong`, no `b` or `script` element, the text between the `<b>` tags as plain text ("hi loud end") and nothing from the `<script>` block, and the text "The sea" with no image request

#### Scenario: Unsafe link
- **WHEN** the body is `[click](javascript:alert(1))` and the owner chooses Preview
- **THEN** "click" shows as text, not a link

#### Scenario: Back to writing
- **WHEN** the owner chooses Preview and then Write
- **THEN** the body shows the same text with the cursor where it was, and nothing has been saved

#### Scenario: Spacing as on the site
- **WHEN** the owner previews a body with a heading, two paragraphs and a list
- **THEN** each `h2`, `p`, `ul` and `li` has the same computed margin, padding, font size and line height as the same Markdown in a page with only the browser's styles and the site's 1.625 line height

#### Scenario: Untitled new post
- **WHEN** the owner previews a new post with no title on 30 December 2026
- **THEN** the preview's heading reads "30 December 2026"

#### Scenario: Untitled published post
- **WHEN** the owner previews the untitled published post from 27 December 2026 with the tag "Notes"
- **THEN** the heading reads "27 December 2026", the line under it reads "Notes", and the date appears once in the preview

#### Scenario: Untitled draft published before
- **WHEN** on 31 December 2026 the owner previews an untitled draft first published on 27 December 2026 and unpublished since
- **THEN** the preview's heading reads "27 December 2026"

#### Scenario: Preview of an empty body
- **WHEN** the body is empty and the owner chooses Preview
- **THEN** the preview reads "Nothing to preview yet."

### Requirement: Slug follows the title until edited
For a draft whose slug was not edited by hand, the slug field SHALL show the title's slug as it is typed (the API's rules). An existing draft keeps its slug when the title gives none. On a new post the shown slug is a preview, not sent: the API sets it, maybe with `-2`, and the hint says so; with no title slug the field is empty and the hint says a date slug is chosen. Editing the slug stops it following.

#### Scenario: Follows the title
- **WHEN** the owner types the title "Café au lait" on a new post
- **THEN** the slug reads `cafe-au-lait` with the hint "Set when you first save. A number is added if it's taken."

#### Scenario: New post's title loses its slug
- **WHEN** the owner types the title "Hello" on a new post, then replaces it with "Київ"
- **THEN** the slug field is empty with the hint "A date slug is chosen when you first save.", and saving sends no `slug`

#### Scenario: Final slug after the first save
- **WHEN** a post with slug `hello` exists and the owner saves a new post titled "Hello"
- **THEN** the create request has no `slug`, and the slug field then reads `hello-2`

#### Scenario: Edited by hand
- **WHEN** the owner sets the slug to `coffee` and then changes the title to "Tea"
- **THEN** the slug stays `coffee`

#### Scenario: An existing draft's slug still follows
- **WHEN** the owner opens a draft titled "Plans" whose slug is `plans-2`, and changes the title to "Plans for 2027"
- **THEN** the slug reads `plans-for-2027`

#### Scenario: Title without ASCII letters
- **WHEN** the owner opens a draft titled "Plans" with slug `plans` and changes the title to "Київ"
- **THEN** the slug stays `plans`

#### Scenario: Invalid slug typed
- **WHEN** the owner types `Hello World` as the slug and saves
- **THEN** the slug field shows "Use lowercase letters a-z, digits and single hyphens." and the API receives no request

### Requirement: A published post's slug is read-only
For a published post the slug SHALL be shown read-only with the note "Unpublish to change the slug.", and no save SHALL send a slug.

#### Scenario: Published post
- **WHEN** the owner opens the published post "Hello" with slug `hello` and changes its title
- **THEN** the slug field is read-only and reads `hello`, the note says "Unpublish to change the slug.", and saving sends no `slug`

#### Scenario: Unpublished again
- **WHEN** the owner unpublishes "Hello" from the editor
- **THEN** the slug field becomes editable

### Requirement: Tags in the editor
The details SHALL list the post's tags, each with a remove button named "Remove tag Go". Typing a name and pressing Enter or a comma SHALL add it; a name that gives the same slug as a listed tag SHALL NOT be added twice. At most 5 tags SHALL be allowed. A name the API would reject SHALL show why under the field and not be added. Removing a tag SHALL move focus to the next remove button, else the previous one, else the tag field.

#### Scenario: Add and remove
- **WHEN** the owner types "Rust" and presses Enter, then presses "Remove tag Go"
- **THEN** the tags read "Rust", focus is on "Remove tag Rust", and the editor reads "Unsaved changes"

#### Scenario: Same tag twice
- **WHEN** the post has "Go" and the owner adds "go"
- **THEN** the post still has one tag "Go" and the field is empty

#### Scenario: Sixth tag
- **WHEN** the post has five tags and the owner adds another
- **THEN** it isn't added, the field is empty and shows "A post can have at most 5 tags."

#### Scenario: Name the API would reject
- **WHEN** the owner adds "Київ", and then a name of 51 characters
- **THEN** neither is added, and the field shows "Use at least one letter a-z or digit." and then "Use at most 50 characters."

#### Scenario: Tag name clashes with an existing tag
- **WHEN** the owner adds "foo" while a tag named "Foo" exists under the slug `foo-old`, saves, and the API answers the tags request with 409
- **THEN** the tags still count as unsaved, the tag field shows "A tag with this name exists in another form. Use its exact name.", and nothing says the slug is taken

#### Scenario: Tags fail to save
- **WHEN** the owner changes the body and the tags and saves, and the API accepts the change but answers the tags request with 500
- **THEN** the body counts as saved, the tags still count as unsaved, and a toast reads "Couldn't save the tags. Try again."

### Requirement: Publish and unpublish from the editor
A saved draft SHALL offer Publish and a published post Unpublish, with the same dialogs as the list (Cancel focused, nothing sent until confirmed). With unsaved changes the confirm button SHALL read "Save and publish" or "Save and unpublish" and save first, and SHALL NOT publish or unpublish when the save fails. A new post SHALL be saved by Publish first. The dialog SHALL keep its wording while it closes.

#### Scenario: Publish a draft
- **WHEN** the owner opens "Plans", chooses Publish and confirms
- **THEN** the API receives a publication request, the status reads "Published", and a toast reads `Published "Plans".`

#### Scenario: Publish with unsaved changes
- **WHEN** the owner changes the body of "Plans" and chooses Publish
- **THEN** the dialog's confirm button reads "Save and publish", and confirming sends the change request before the publication request

#### Scenario: Save fails before publishing
- **WHEN** the owner confirms "Save and publish" and the change request fails with anything but 401
- **THEN** no publication request is sent, the status still reads "Draft", and a toast reads "Not published: couldn't save the post. Try again."

#### Scenario: Unpublish
- **WHEN** the owner opens "Hello", chooses Unpublish and presses Cancel
- **THEN** the dialog closes with focus back on the Unpublish button, and the API has received no publication request

#### Scenario: Wording while the dialog closes
- **WHEN** the owner chooses Unpublish on "Hello" and presses Cancel
- **THEN** from the press until the dialog is gone, its title and buttons read "Unpublish", never "Publish"

#### Scenario: Session ended at the publication request
- **WHEN** the owner confirms "Save and publish", the change request succeeds and the publication request answers 401
- **THEN** the changes count as saved, the status still reads "Draft", and the only toast is the signed-out toast of studio-sign-in

### Requirement: Back to the list
The editor's "Posts" link SHALL lead to the list address the owner last opened in this tab, with its status, tag, search, sort and page, or to `/` when there is none. Only a list address of this studio SHALL be used.

#### Scenario: Back to a filtered list
- **WHEN** the owner opens `/?status=draft&q=sea`, follows a post's title, and follows "Posts"
- **THEN** the address is `/?status=draft&q=sea`

#### Scenario: Opened directly
- **WHEN** the owner opens `/posts/{id}` in a new tab and follows "Posts"
- **THEN** the address is `/`

### Requirement: Editor on a laptop
When the window is at least 1024 CSS pixels wide and the editor's content area at least 52 rem, the editor SHALL show a header with the "Posts" link, the `h1`, the saved or unsaved note and the actions; below it the title, toolbar and body; and a details column on the right with the status and dates, slug and tags. The actions SHALL be Publish or Unpublish, then Save last, in the same places for a draft and a published post. The page SHALL NOT scroll sideways.

#### Scenario: Laptop
- **WHEN** the editor of "Plans" is shown 1280 CSS pixels wide
- **THEN** the details column is to the right of the body, holding "Draft", the created and updated dates, the slug and the tags, and Publish and then Save are in the header

#### Scenario: Save stays in place
- **WHEN** the owner, 1280 CSS pixels wide, publishes "Plans" and then unpublishes it
- **THEN** Save is the header's last button each time and its right edge is at the same position before publishing, after publishing and after unpublishing

#### Scenario: The main action is filled
- **WHEN** the editor shows the draft "Plans" and then the published "Hello", each with unsaved changes
- **THEN** for "Plans" Publish has the orange fill and Save the outline, and for "Hello" Save has the orange fill and Unpublish the outline

#### Scenario: Disabled Save looks inactive
- **WHEN** the editor shows the published "Hello" with nothing unsaved
- **THEN** Save is disabled and shows the muted fill and muted text, not the orange fill

#### Scenario: Larger text
- **WHEN** the editor is shown 1024 CSS pixels wide with text at 200%, where the content area is narrower than 52 rem
- **THEN** it uses the one-column layout and doesn't scroll sideways

### Requirement: Editor on a phone
Otherwise, the editor SHALL be one column: a header with a "Posts" link, "Details" and Save; a status row with the status in words, the save note, and Publish or Unpublish; then the title, toolbar and body. "Details" SHALL open a bottom sheet with the status and dates, slug and tags. Controls SHALL be at least 44 by 44 CSS pixels, except that below 352 CSS pixels toolbar buttons may be 38 wide, still 44 high.

#### Scenario: Phone
- **WHEN** the editor of "Plans" is shown 375 CSS pixels wide
- **THEN** the page has no details column, the header shows Details and Save, the status row shows "Draft", the save note and Publish, and the page doesn't scroll sideways

#### Scenario: Published on a phone
- **WHEN** the editor of the published "Hello" is shown 375 CSS pixels wide
- **THEN** the status row shows "Published" and Unpublish, and Save keeps the orange fill when enabled

#### Scenario: Details sheet
- **WHEN** the owner, 375 CSS pixels wide, presses Details
- **THEN** a sheet from the bottom shows the dates, slug and tags and no Publish or Unpublish, and Escape closes it with focus back on Details

#### Scenario: Publish from the status row
- **WHEN** the owner, 375 CSS pixels wide, presses Publish in the status row of "Plans", and then presses Cancel; then presses it again and presses Escape
- **THEN** the publication dialog opens each time, and each time it closes focus is back on the status row's Publish

#### Scenario: Busy while publishing
- **WHEN** the owner, 375 CSS pixels wide, changes the body of "Plans" and confirms "Save and publish", and the requests are held
- **THEN** during the requests Save and the status row's Publish are disabled; when they succeed the status row shows Unpublish, enabled

#### Scenario: Busy, then a failure
- **WHEN** the owner, 375 CSS pixels wide, confirms Publish on "Plans" and the held publication request then fails
- **THEN** during the request Save and Publish are disabled; afterwards the status row shows Publish again, enabled

#### Scenario: Disabled Save on a phone
- **WHEN** the editor of "Plans" is shown 375 CSS pixels wide with nothing unsaved
- **THEN** Save is disabled and shows the muted fill and muted text, not the orange fill

#### Scenario: Larger text on a phone
- **WHEN** the editor of "Plans" is shown 375 CSS pixels wide with text at 200%
- **THEN** the page doesn't scroll sideways, Details, Save and Publish are each at least 44 by 44, and the toolbar's top is at the header's bottom edge

#### Scenario: Narrow phone
- **WHEN** the editor of "Plans" is shown 320 CSS pixels wide
- **THEN** the page doesn't scroll sideways, the "Posts" link, Details, Save and Publish are each at least 44 by 44, and all eight toolbar buttons are inside the window, each at least 38 wide and 44 high

#### Scenario: Toolbar stays reachable
- **WHEN** the owner, 375 CSS pixels wide, scrolls down a long body
- **THEN** the toolbar stays directly below the header, status row included, while the body is in view

### Requirement: Editor fields and tabs are accessible
The title and body fields SHALL be named "Title" and "Body". Write and Preview SHALL be a tab list with Left and Right Arrow moving between them. A field's accessible description SHALL be its hint, if it shows one, then its problem, if it has one. A field's problem SHALL be in a polite live region, so it is announced when it appears while focus stays in the field. The save note SHALL be a polite status, announced when it changes.

#### Scenario: Tabs
- **WHEN** focus is on the Write tab and the owner presses Right Arrow
- **THEN** the Preview tab is focused and selected (`aria-selected="true"`), the tab list has role `tablist`, and the preview is in a `tabpanel` named by its tab

#### Scenario: Field names
- **WHEN** a screen reader lists the editor's form fields
- **THEN** they include a text field named "Title" and a multi-line text field named "Body", although neither shows a visible frame

#### Scenario: Problem read with its field
- **WHEN** the title field shows "Use at most 200 characters."
- **THEN** the title field is marked invalid and its accessible description is that message

#### Scenario: Hint read with its field
- **WHEN** the owner opens the published post "Hello"
- **THEN** the slug field's accessible description is "Unpublish to change the slug.", and the tag field's is "Enter or comma adds it. Up to 5."

#### Scenario: Hint and problem together
- **WHEN** the tag field shows "A post can have at most 5 tags."
- **THEN** the tag field's accessible description is "Enter or comma adds it. Up to 5. A post can have at most 5 tags."

#### Scenario: Problem announced in place
- **WHEN** the post has five tags and the owner adds a sixth with Enter, focus staying in the field
- **THEN** "A post can have at most 5 tags." appears inside an element with `aria-live="polite"` that was on the page before it, and no element has role `alert` for it

#### Scenario: Save state announced
- **WHEN** the owner saves and the note changes from "Unsaved changes" to "Saving…" to "Saved"
- **THEN** the note is in a `role="status"` region, so each change is announced politely

### Requirement: A failed save before a publication says so
When the save before Publish or Unpublish fails, the dialog SHALL be closed and nothing SHALL be published or unpublished. A field with a problem, if any, SHALL take focus. Every failure except a post that is gone or an ended session (which shows the signed-out toast of studio-sign-in) SHALL show a toast that starts with the outcome, "Not published:" or "Still published:", in place of the plain save toast ("Couldn't save the post. Try again.").

#### Scenario: Slug taken after confirming
- **WHEN** the owner sets the slug of "Plans" to `hello`, which another post has, chooses Publish and confirms "Save and publish"
- **THEN** the dialog closes, no publication request is sent, the status still reads "Draft", the slug field shows "Another post uses this slug." and has focus, and a toast reads "Not published: fix the slug, then publish."

#### Scenario: Tag clash after confirming
- **WHEN** the owner adds "foo" to "Plans" while a tag named "Foo" exists under the slug `foo-old`, chooses Publish and confirms "Save and publish", and the API answers the tags request with 409
- **THEN** the dialog closes, no publication request is sent, the status still reads "Draft", the tags still count as unsaved, the tag field shows "A tag with this name exists in another form. Use its exact name." and has focus, and a toast reads "Not published: fix the tags, then publish."

#### Scenario: Post gone before publishing
- **WHEN** the owner changes the body of "Plans", confirms "Save and publish", and the change request answers 404
- **THEN** no publication request is sent, and the toast reads "This post no longer exists.", with no "Not published:" toast

#### Scenario: Save fails before unpublishing
- **WHEN** the owner changes the tags of the published "Hello", confirms "Save and unpublish", and the tags request fails
- **THEN** no publication request is sent, the status still reads "Published", and a toast reads "Still published: couldn't save the tags. Try again."

#### Scenario: Session ended before publishing
- **WHEN** the owner confirms "Save and publish" and the change request answers 401
- **THEN** no publication request is sent, the status still reads "Draft", and the only toast is "You're signed out. Sign in, then try again."

### Requirement: A studio link followed during a save waits for it
A studio link followed while a save runs SHALL wait for the save. When it ends, the editor SHALL leave if nothing is unsaved, else open the "Leave without saving?" dialog. Other studio links followed meanwhile SHALL do nothing. Links opened in a new tab or window, and the browser's own navigation, SHALL behave as before.

#### Scenario: Link followed during a save
- **WHEN** the owner changes the title of "Plans", saves, and follows the "Posts" link while the save request is held
- **THEN** no dialog opens and the address doesn't change while the request is held, and once it succeeds the list is shown

#### Scenario: Typing while a link waits
- **WHEN** the owner follows the "Posts" link while a save of "Plans" is held, types in the body, and the save then succeeds
- **THEN** the "Leave without saving?" dialog opens and the editor keeps the typed text

#### Scenario: Save fails while a link waits
- **WHEN** the owner follows the "Posts" link while a save of "Plans" is held, and the change request then fails
- **THEN** the "Leave without saving?" dialog opens, and the toast reads "Couldn't save the post. Try again."

#### Scenario: A second link while one waits
- **WHEN** the owner follows "Posts" while a save is held, then follows another studio link, and the save succeeds
- **THEN** the address is the "Posts" link's list address

### Requirement: A typed tag is added before saving
Save, Cmd/Ctrl+S, Publish and Unpublish SHALL first add a name typed in the tag field and not yet added, by the field's rules. A duplicate SHALL be dropped. Any other refusal SHALL stop them with its reason under the field. A sixth tag's text SHALL be cleared, whether it was added with Enter or by saving; any other refused name SHALL stay in the field. Text of only spaces SHALL be cleared, and the save SHALL go on.

#### Scenario: Typed tag saved
- **WHEN** the owner types "Rust" in the tag field of "Plans" without pressing Enter, and saves with the Save button or Cmd/Ctrl+S
- **THEN** the tags request holds "Rust", the tags read "Rust", and the field is empty

#### Scenario: Typed tag on a new post
- **WHEN** on a new post the owner types only "Rust" in the tag field
- **THEN** Save is enabled, and saving creates the post with the tag "Rust"

#### Scenario: Typed duplicate on save
- **WHEN** the post has "Go", the owner types "go" in the tag field and changes the body, then saves
- **THEN** the body is saved, no tags request is sent, the tags read "Go" and the field is empty

#### Scenario: Only spaces typed
- **WHEN** the owner types three spaces in the tag field of "Plans", changes the body and saves
- **THEN** the body is saved, no tags request is sent, and the tag field is empty

#### Scenario: Typed sixth tag on save
- **WHEN** the post has five tags, the owner types a sixth name and changes the body, then saves
- **THEN** no request is sent, the field is empty and shows "A post can have at most 5 tags.", and the editor still reads "Unsaved changes"

#### Scenario: Typed invalid name on save
- **WHEN** the owner types "Київ" in the tag field and saves
- **THEN** no request is sent, the field keeps "Київ" and shows "Use at least one letter a-z or digit.", and focus is in the tag field

#### Scenario: Typed invalid name on a phone
- **WHEN** the owner, 375 CSS pixels wide, types "Київ" in the tag field, closes the Details sheet and presses Save
- **THEN** no request is sent, and the Details sheet opens with focus in the tag field showing "Use at least one letter a-z or digit."

### Requirement: Publish checks the fields before its dialog
Before the Publish or Unpublish dialog opens, the editor SHALL check the fields by the browser's rules, a typed tag included. A problem SHALL show under its field and take focus, on a phone in the Details sheet, and no dialog SHALL open.

#### Scenario: Invalid slug before the dialog
- **WHEN** the owner sets the slug of "Plans" to `My Slug!!` and chooses Publish
- **THEN** no dialog opens, the slug field shows "Use lowercase letters a-z, digits and single hyphens." and has focus, and the API receives no request

#### Scenario: Invalid slug on a phone
- **WHEN** the owner, 375 CSS pixels wide, sets the slug of "Plans" to `My Slug!!`, closes the Details sheet and presses Publish in the status row
- **THEN** no dialog opens, and the Details sheet opens with focus in the slug field showing the problem

#### Scenario: A typed tag stays added after Cancel
- **WHEN** the owner types "Rust" in the tag field of "Plans", presses Publish, and then Cancel in the dialog
- **THEN** the tags read "Go" and "Rust", the tag field is empty, the editor reads "Unsaved changes", and the API has received no request

### Requirement: Slug format is checked on leaving the field
When the owner leaves a slug field whose slug a save would send, the editor SHALL check it by the browser's rules and show any problem under it. While such a format problem shows, whether found on leaving the field, by Save or before a dialog, each edit SHALL check it again. No slug SHALL be sent to the API to check it; whether another post has it is known only when saving, and that problem SHALL clear when the slug changes.

#### Scenario: Invalid slug on leaving the field
- **WHEN** the owner types `My Slug!!` as the slug of "Plans" and moves focus to the tag field
- **THEN** the slug field shows "Use lowercase letters a-z, digits and single hyphens." and the API receives no request

#### Scenario: Fixed while typing
- **WHEN** the slug field shows that problem and the owner deletes characters until it reads `my-slug`
- **THEN** the problem is gone as soon as the slug is valid, with no request sent

#### Scenario: Found by Cmd/Ctrl+S
- **WHEN** focus stays in the slug field, the owner types `My Slug!!`, presses Cmd/Ctrl+S, then edits it to `My Slug` and then to `my-slug`
- **THEN** the format problem shows after Cmd/Ctrl+S and after `My Slug`, and is gone at `my-slug`, with no request sent

#### Scenario: A new post's slug cleared
- **WHEN** on a new post titled "Hello" the owner clears the slug, leaves the field, and then types `My`
- **THEN** no problem is shown at either point

#### Scenario: Not edited
- **WHEN** the owner tabs through the slug field of a new post whose slug follows the title "Hello"
- **THEN** no problem is shown

#### Scenario: Taken slug cleared by an edit
- **WHEN** the slug field shows "Another post uses this slug." after a save, and the owner types one character in it
- **THEN** the problem is gone

### Requirement: Dates after a publication change come from the API
After Publish, the editor SHALL show the status and dates of the post the API returned. After Unpublish, it SHALL read the post again and show those. When that read fails, or Publish's answer holds no readable post, the change SHALL still count as done: the status SHALL change, the dates SHALL stay as they were, and the toast SHALL say the details couldn't be refreshed.

#### Scenario: Publish
- **WHEN** the owner publishes "Plans" and the API answers with `publishedAt` and `updatedAt` of 31 Dec 2026, 09:00, while the browser's clock says 10:00
- **THEN** the details read "Published 31 Dec 2026, 09:00" and the updated date's exact time is 31 Dec 2026, 09:00

#### Scenario: Unpublish
- **WHEN** the owner unpublishes "Hello" and the API's post then has `updatedAt` 31 Dec 2026, 09:00
- **THEN** the status reads "Draft" and the updated date's exact time is 31 Dec 2026, 09:00

#### Scenario: Read fails after unpublishing
- **WHEN** the owner unpublishes "Hello", the publication request succeeds and the following read fails
- **THEN** the status reads "Draft", the dates are unchanged, the slug becomes editable, and the toast reads `Unpublished "Hello", but its details couldn't be refreshed. Reload to update them.`, not "Couldn't unpublish"

#### Scenario: Unreadable answer to Publish
- **WHEN** the owner publishes "Plans" and the API answers 200 with a body that isn't a post
- **THEN** the status reads "Published", the dates are unchanged, and the toast reads `Published "Plans", but its details couldn't be refreshed. Reload to update them.`
