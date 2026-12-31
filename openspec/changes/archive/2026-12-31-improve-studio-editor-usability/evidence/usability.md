# Usability review: studio editor usability fixes (task 8.3)

A zero-context reviewer (a subagent with no memory, lessons, design documents or source) tested the production build at http://127.0.0.1:3203 with the e2e fake API, using Playwright scripts at 1280x800 and 390x844 (isMobile, hasTouch), in light and dark. Its report follows unchanged; the triage is at the end.


### How I tested

I drove the studio at http://127.0.0.1:3203 with Playwright (Chromium) scripts at two sizes: a laptop (1280x800) and a phone (390x844, `isMobile`, `hasTouch`). I used light mode on both, and dark mode in the editor on both. I reset the fake API (`POST /actions/__reset`) before each run. On each run I:

- opened the post list and clicked "New post";
- wrote a post, saved it with the button and with Cmd+S, then edited it again;
- published and unpublished drafts and published posts, with and without unsaved edits, and clicked the same spot again after publishing;
- set the slugs `My Slug!!`, `a--b`, `Hello`, an empty slug and `hello` (already used by another post), then pressed Save and Publish;
- added tags (Enter, comma, a duplicate, a sixth, a 60-character tag), removed one, and saved with a tag typed but not entered;
- left the editor through both "Posts" links, browser Back and reload while I had unsaved changes;
- clicked "Posts" while a save was running. I delayed the save request by 3 seconds in the browser so I had time to click.

I read the screenshots I took and the accessibility tree. I did not look at the provided evidence screenshots, because my own covered the same states. All my screenshots and scripts are in /Users/mandrii/.kiro/crew/scratch/a08b7320/usability/.

### Answers

1. **Can a new owner write and save a new post? Yes.** "New post" opens a clean editor with a Title field marked "(optional)" and a Markdown body. Save is greyed out until you type. After Save, the URL changes to the post's own address, the heading changes from "New post" to "Edit post", and the sidebar shows "Updated just now" and a slug made from the title (`my-first-walk`). Cmd+S also saves. A post with no title gets a date as its name ("31 December 2026") and a date slug.

2. **Can they tell saved from unsaved changes, and when Save can be pressed? Partly.** The top bar reads "Unsaved changes" (with an orange dot), then "Saving…", then "Saved". That label is clear. On a draft, the disabled Save button is faint and the enabled one has a dark label, which is subtle but readable. On a **published** post, Save looks exactly the same whether you can press it or not: grey fill, grey text, full opacity in both states (L-pubdirty.png vs L-published.png). On the phone, the enabled Save turns orange and the difference is clear. While saving, "Saving…" appears twice, once in the status text and once on the button.

3. **Can they publish and unpublish on the laptop and the phone? Is it obvious on the phone? Yes, and mostly yes.**
   - Laptop: Publish is the orange button at top right and opens a confirm dialog ("Publish "Plans"? It will appear on the public site."). If there are unsaved edits, the dialog's button reads "Save and publish". A toast confirms the result. Unpublish works the same way ("Save and unpublish" when there are unsaved edits).
   - Phone: Publish is an orange text link with an icon on the second row, right side ("Draft · Unsaved changes … Publish"). It is visible without opening anything. It is smaller and less button-like than Save, but I found it at once. Details (slug, tags) is a bottom sheet.

4. **After publishing, are the buttons where you expect them? Partly.** Unpublish takes the exact spot where Publish was, on both the laptop and the phone. A habitual second click on that spot opens "Unpublish "Plans"?". The confirm dialog prevents an accident, but the most likely mistake is one click away. The laptop also changes the button's style from a filled orange "Publish" to an outlined "Unpublish". After that, no button in the bar is coloured, so the bar no longer shows what to do next.

5. **What happens when something is wrong before publishing? Partly.**
   - `My Slug!!`: while you type, the hint under Slug simply disappears and nothing replaces it. On Save, red text appears: "Use lowercase letters a-z, digits and single hyphens." Publish does not open the dialog. It moves focus to the slug field, and on the phone it opens the Details sheet with the slug focused, which works well. There is no toast and no explanation next to the button.
   - `hello` (taken): Save shows "Another post uses this slug." Publish, however, still opens the "Publish?" confirm dialog. You confirm, and only then get a toast: "Not published: fix the slug, then publish." So the two kinds of slug error behave differently.
   - **In both cases the whole save is refused, not just the slug.** I changed the body, typed a bad slug and pressed Save (or "Save and publish"). On reload, the body edit was gone (the body was back to "Ideas for 2027"). The only signal is that "Unsaved changes" stays and a small red line appears in the sidebar. A user who doesn't look at the sidebar will think the post saved.
   - The rules are not explained up front. An empty slug is refused on an existing post, even though a new post says one is chosen for you. `Hello` is refused instead of being lowercased automatically.

6. **Tags: is the behaviour clear? Mostly yes.**
   - Enter and comma both add a tag, and the × button removes one. After a removal, focus moves to the next chip.
   - A sixth tag shows "A post can have at most 5 tags." in red and clears what you typed, so that text is lost.
   - A duplicate ("Go" when Go exists) is dropped silently, and your text is cleared.
   - A 60-character tag shows "Use at most 50 characters." and your text is kept.
   - A tag typed without pressing Enter is added when you save. That is helpful, but nothing says it will happen. Typing in the tag box alone switches the status to "Unsaved changes".
   - Backspace in the empty box does not remove the last chip, which many tag inputs do.
   - The helper line "Up to 5." stays under the red error, so two lines say the same thing.

7. **Does leaving with unsaved changes protect your work? Yes.** Both "Posts" links (the back link and the rail icon) on the laptop, and "Posts" on the phone, open "Leave without saving? Your changes to "Plans" will be lost." with Cancel and Leave. Escape cancels. Browser Back and reload show the browser's own "leave site?" prompt. If you click "Posts" while a save is running, no dialog appears: the page waits for the save to finish, then goes to the list, and the text is saved. During that wait (3 s in my test) nothing shows that your click was received.

8. **Anything else? Yes.** See the table below. The main extra problems are that focus rings look like error rings, edits to a published post go live with no notice, and the success toasts stack up and contradict each other.

### Findings

| # | Severity | Where | What I saw | What I'd expect |
|---|---|---|---|---|
| 1 | P1 | Editor, Save / "Save and publish" with a bad or taken slug (all sizes) | The whole save is refused. Body and title edits are not stored, and reloading loses them. The only signal is "Unsaved changes" staying on and a small red line in the sidebar (hidden in the Details sheet on the phone). | Save the content and refuse only the slug, or say clearly in the main view: "Not saved: fix the slug". |
| 2 | P1 | Editor top bar, published post (laptop, light and dark) | Save looks identical enabled and disabled: same grey fill, same text colour, opacity 1. You can't tell if there is anything to save. | A clear enabled state, as on drafts and on the phone. |
| 3 | P2 | Publish with a taken slug (`hello`) | A confirm dialog opens, you confirm, then the toast says "Not published: fix the slug, then publish." The invalid-format slug, by contrast, never opens the dialog. | Check before asking for confirmation, the same way for both errors. |
| 4 | P2 | Slug field while typing an invalid slug | The hint text disappears and no rule is shown until you press Save. | Show the rule (or the error) as you type, or keep the hint. |
| 5 | P2 | Slug rules | `Hello` is rejected rather than lowercased. An empty slug is rejected on an existing post, but on a new post an empty slug means "chosen for you". | Normalise case and spaces, or explain. Treat empty the same everywhere. |
| 6 | P2 | Publish → Unpublish in the same spot (laptop and phone) | A habitual second click on the same spot opens the Unpublish dialog. Only the confirm prevents an accident. | Move Unpublish away from where Publish was (for example into a menu or Details), or keep the confirm (as now). |
| 7 | P2 | Saving a published post | Save on a live post updates the public site at once, with no notice. Even a toast like "Updated on the public site" is missing. Drafts and publishing both get toasts. | Say that the change is live, or label the button "Update". |
| 8 | P2 | Tags: sixth tag and duplicate tag | The sixth tag's text is cleared along with the error. A duplicate is dropped with no message. | Keep the text when refusing it, and say "Already added". |
| 9 | P2 | Clicking "Posts" during a save | No feedback for several seconds, then the page leaves. | Show that the click was received (for example "Saving, then leaving…"). |
| 10 | P1 (a11y) | Focus ring vs error ring (all inputs, light and dark) | The focus outline on the body, slug and tag boxes is the same orange-red as the error state. A focused, valid field looks like an error. An unfocused invalid slug has no red border at all, only red text. | A distinct focus colour, and an error border that stays when the field loses focus. |
| 11 | P3 | Toasts (phone) | "Published "Plans"." stays on screen above "Unpublished "Plans"." Both are visible at once and contradict each other. | Replace the old toast. |
| 12 | P3 | Phone Details sheet | No close or Done button. It closes only by tapping the dimmed area, Escape or the drag handle. | A visible close button. |
| 13 | P3 | Phone Details sheet, dark mode | Tag chips have no visible background, only "Go ×" text. On the laptop in dark mode the chips have one. | Consistent chip style. |
| 14 | P3 | Tag input | Backspace in the empty box does not remove the last tag. The tag typed without Enter is auto-added on save with no hint. The hint "Up to 5." stays under the red error. | Common tag-input habits, and one message at a time. |
| 15 | P3 | Saving state | "Saving…" shows twice (status text and button label). | Once. |
| 16 | P3 | Post list, untitled posts | The italic date stands in for the title, followed by the slug ("27 December 2026 sea-walk"). It is readable but looks like a title and tag joined together. | Mark it as untitled, or separate the slug visually. |
| 17 | P3 | Editor body textarea | Text sits flush against the focus outline with no inner padding (text starts at x=166, border at x=162). | A little padding. |
| 18 | P3 | Phone list | "New post" is an icon-only "+" button. Its label exists for screen readers but isn't visible. | Acceptable. A label would help first-time users. |

### What I did not check

- The public site itself: whether a published post really appears there and an unpublished one disappears. I only saw the studio's own status.
- The Preview tab's rendering beyond one screenshot, and the formatting toolbar buttons (Heading, Bold, Link and the rest).
- Search, sorting, the status filters, tag filter links and the "…" row menu on the post list, and deleting posts.
- Real network failures, such as the API being down or a request timing out. I only simulated a slow save.
- Screen readers and contrast measurements. I only read the accessibility tree and focus order: the fields are labelled, and the tab order is logical.
- Real touch devices, Safari or Firefox (Chromium emulation only), the on-screen keyboard covering fields, and widths other than 1280 and 390.
- Two tabs editing the same post at once.
- The provided evidence screenshots. I used my own.

Risk: some timings, such as the "Saving…" state and leaving during a save, came from a save I delayed in the browser. Real latency may feel different.

## Triage (task 8.3)

Each finding was checked against the running build (from 490a711) before it was placed. No P0 or P1 holds, so nothing is fixed in this change.

| # | Finding | Checked | Decision |
|---|---|---|---|
| 2 | P1: Save on a published post looks the same enabled and disabled | Not a bug. The reviewer's screenshot (`L-pubdirty.png`) was taken right after `fill()`. Read at that moment, Save is already enabled but still `rgb(241, 245, 249)`; once its 150 ms `transition-all` ends it is `rgb(194, 65, 12)`, the orange. The e2e test "the main action has the orange fill: Save for a published post" waits and passes. | No change. |
| 1 | P1: a bad or taken slug refuses the whole save, with little sign | As specified ("Save problems are shown in the studio's words": nothing is sent and every value is kept). The editor keeps the text, "Unsaved changes" stays, focus moves to the slug (the sheet opens on a phone), and a reload asks first (the browser's leave prompt). The reviewer's scripted reload went past that prompt, which discards unsaved text as designed. What is missing is a message where the owner looks: Publish says "Not published: …", a plain Save says nothing. | Not P1. Backlog, P2: a refused Save shows "Not saved: fix the slug" as Publish does. |
| 3 | A taken slug is found only after the dialog | As designed (design.md §4): only the API knows whether another post uses a slug, and checking on every key was ruled out. | No change. |
| 6 | Unpublish sits where Publish was | As decided in explore (option A, with the confirm dialog guarding it). | No change. |
| 7 | Saving a published post updates the site with no notice | New, and reasonable. | Backlog, P2: say that a published post's save is live, by a toast or by naming the button "Update". |
| 8 | A sixth tag's text is cleared; a duplicate is dropped silently | As specified ("Tags in the editor", "A typed tag is added before saving"). | No change. |
| 4, 5, 9, 10, 11, 12, 15, 17 | Slug rule shown only after leaving the field; `Hello` not lowercased; no sign that Posts waits during a long save; the focus ring is the same orange as errors and an invalid field has no red border; old toasts stay beside new ones; the Details sheet has no close button; "Saving…" shows twice; the body text sits against its focus ring | Polish. None blocks a task; each problem is also stated in text (WCAG 1.4.1 holds). Several existed before this change. | Backlog, P3, one line. |
| 13 | Dark sheet chips have no fill | Already in the backlog from the audit (8.2). | No change. |
| 14, 16, 18 | Backspace focuses the last tag's remove button; untitled list rows; icon-only "+" | As designed (Backspace keeps one stray key from deleting a tag), or the list, outside this change. | No change. |
