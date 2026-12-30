# Usability report: blog studio (first-time owner)

Tested live at http://127.0.0.1:3203 with Playwright at 1280x800 (light, plus dark once on the post list) and 390x844 (isMobile, hasTouch). I also looked at the supplied screenshots (the `*.png` files in this folder). My own screenshots were scratch files and are not kept.

## Answers

**1. Can a new owner write and save a new post? Yes.**
"New post" is the obvious orange button on the list. The editor has a large title field ("Title (optional)") and a body ("Write in Markdown…"). Save (button or Cmd+S) moved me from `/posts/new` to `/posts/<id>`, and the heading changed from "New post" to "Edit post". I hesitated at first because the title has no visible box, so it looks like a heading rather than an input.

**2. Can they tell saved from unsaved changes? Yes, with one doubt.**
The header shows an orange dot with "Unsaved changes" or a plain "Saved", Save greys out when nothing has changed, and the sidebar says "Not saved yet" or "Updated just now". In my own runs these always agreed. Two of the supplied screenshots (`editor-1280-light.png`, `editor-375-light.png`) show "Unsaved changes" next to a greyed-out Save. That left me unsure whether I could save at that moment. I could not reproduce it, so it may be a brief "saving" state that has no label. On the phone, the disabled Save is a pale orange that still looks tappable.

**3. Can they format text with the toolbar? Yes.**
The buttons are Heading, Bold, Italic, Link, Bulleted list, Numbered list, Quote and Code. They wrap the selection in Markdown: Bold turned "bold me" into `**bold me**`, and Italic on the phone gave `_ne_`. The buttons are icons only. A new owner sees raw Markdown symbols in the Write view and has to open Preview to see the result. Someone who doesn't know Markdown may think formatting failed.

**4. Can they preview the post? Yes.**
The Write/Preview tabs sit above the title. Preview rendered the heading, bold, link and list correctly, and showed "Draft · travel, food, a, b, c" under the title. On the phone, the tabs work the same way.

**5. Can they change the slug and tags? Yes.**
The slug fills itself from the title ("Follows the title until you edit it."). Typing "My Custom Slug!!" was accepted silently. The error ("Use lowercase letters a-z, digits and single hyphens.") only appeared after I pressed Save. Tags are added with Enter or a comma, duplicates are merged ("Travel" after "travel"), each tag has an × to remove it, and a sixth tag shows "A post can have at most 5 tags." Once a post is published, the slug is locked with the note "Unpublish to change the slug." That is clear.

**6. Can they publish and unpublish from the editor? Yes.**
Publish opens a confirmation ("Publish "Usability run"? It will appear on the public site.", with Cancel and "Save and publish"). After that the status becomes Published, a toast says "Published …", and the header button changes to Unpublish, which has its own confirmation. Two things confused me. The dialog let me "Save and publish" with an invalid slug and then quietly left the post as a Draft with only the inline slug error. After publishing, the orange primary button in the top-right corner becomes Save, and Unpublish moves into the spot where Save used to be.

**7. Can they do all of the above on a phone? Partly.**
Writing, formatting, saving, preview, slug, tags, publishing and going back all worked. Touch targets are 44px or larger. Publish is not in the phone header, though, only Save and "Details". I had to guess that Publish lives at the bottom of the Details sheet, along with the slug and tags. A tapped toolbar button stayed with a blue highlight afterwards.

**8. Can they get back to the post list, and what happens with unsaved changes? Yes.**
"‹ Posts" at the top left goes back to the list. With unsaved changes it shows an in-app dialog: "Leave without saving? Your changes to "My first test post" will be lost." with Cancel and Leave. Browser reload and Back trigger the browser's own "leave site?" prompt, so edits are protected there too.

## Problems found

| Sev | Where | What happened | What I expected |
|---|---|---|---|
| P2 | Phone editor header | No Publish button. It is hidden at the bottom of the "Details" sheet. | Publish (or Unpublish) visible in the header or status bar, or a label like "Details & publish". |
| P2 | Publish dialog, invalid slug | "Save and publish" was offered with an invalid slug. Confirming left the post as a Draft, and the only sign was the red text under the slug. | Check the slug before the dialog opens, or show a clear "Couldn't publish: fix the slug" message. |
| P2 | Desktop header after publishing | The buttons swap places. Orange Save takes the far-right primary spot where Publish was, and Unpublish takes Save's old place, so a habitual click on the left button now unpublishes (a confirmation does appear). | Stable button positions, with Save always in the same place. |
| P2 | Save state (supplied screenshots `editor-1280-light.png`, `editor-375-light.png`) | "Unsaved changes" is shown while Save is disabled. I could not reproduce it live. | If this is "saving…", label it as "Saving…". Otherwise Save should be enabled whenever there are unsaved changes. |
| P3 | Slug field | Invalid characters are accepted with no feedback until Save. | Validate as I type, or turn "My Custom Slug!!" into "my-custom-slug". |
| P3 | Phone Save button | The disabled state is a pale orange that still looks like an active button. | A clearly inactive look, as on desktop (grey). |
| P3 | Write view / toolbar | The toolbar inserts raw Markdown (`**`, `_`) and the buttons have no visible labels. New owners may think formatting didn't work. | Tooltips, or a hint such as "Formatting shows in Preview". |
| P3 | Title field | No visible input border, so it reads like static heading text. | A subtle placeholder style or border on hover and focus. |
| P3 | Tags at the limit | After the 5-tag error, the rejected text ("d") stays in the input. | Clear the input, or disable it at 5 tags. |
| P3 | Phone toolbar | The tapped button keeps a blue highlight after the tap. | No leftover highlight. |
| P3 | Desktop focus | The keyboard focus ring wraps the title and body together as one square box. | A focus ring on the field that actually has focus. |

No P0 or P1 problems found. Not checked: screen-reader announcements, keyboard-only use of the dialogs and Details sheet, very long posts, deleting a post, and dark mode in the editor (dark was checked on the list only).


## Triage (task 10.2)

The reviewer found no P0 or P1 problems, so there is nothing to fix in this change. Each finding was checked against the running studio (built from ae15e76) before it was placed.

| Finding | Checked | Decision |
|---|---|---|
| "Unsaved changes" next to a disabled Save in `editor-1280-light.png` and `editor-375-light.png` | These were the fallback screenshots taken right after typing. Save is enabled at once (`disabled=false`), but the button's opacity fades from 0.5 to 1 over its transition, and the screenshot caught it halfway. Live, Save is enabled whenever the note says "Unsaved changes". | No bug. Retaking those screenshots after the fade is not needed for the record. |
| Phone: Publish only in the Details sheet | As designed (design.md §6: the phone header keeps Details and Save). | Backlog, P2: name the button for what it holds, or show Publish on the phone. |
| Publish with an invalid slug leaves a draft with only the slug message | As specified (specs/studio-editor "Publish and unpublish from the editor"): the save runs first and fails, so nothing is published; the slug problem is shown under the field. The reviewer missed it. | Backlog, P2: check the fields before the dialog opens, or say "Not published" in the dialog's outcome. |
| Laptop header buttons change places after publishing | This matches the P3 already noted in the audit (Unpublish before Save). | That backlog line is raised to P2, with this finding added. |
| Slug checked only on Save; disabled phone Save looks active; toolbar shows raw Markdown; title has no box; rejected sixth tag text stays; tap highlight on the phone toolbar; focus ring around the body | Polish. The "title and body" ring is the body's own ring (the title is not inside it). | Backlog, P3, one line. |

Correction to answer 8 (found in code review): Back is not guarded. The reviewer opened the editor by its address, so Back left the studio's page entirely and the browser asked through `beforeunload`. From the list, Back after following a title is a client navigation that the App Router can't stop, and unsaved changes are lost (add-studio-post-editor design.md §8; the backlog keeps the idea of saving unsaved text in the browser).
