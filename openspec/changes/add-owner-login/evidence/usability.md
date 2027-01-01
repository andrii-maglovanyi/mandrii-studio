# Usability review: owner sign-in (task 5.3)

A zero-context reviewer (a subagent with no memory, lessons, design documents or source) tested the production build at http://127.0.0.1:3231 with the e2e fake API on 4031, using its own Playwright scripts at 1280x800 and 390x844 (`isMobile`, `hasTouch`), light and dark. It was told only how the fake stands in for email (a link is `/sign-in/link#<43 characters>`, two tokens act as used and expired) and how to end the session (`__end-session`). Its report follows unchanged; the triage is at the end. Its 76 screenshots stayed in the session's scratch folder; the audit's screenshots in this folder show the same states.


## How I tested

- Playwright Chromium, driven by `/Users/mandrii/.kiro/crew/scratch/703e934f/usability/run.mjs` (the four tasks end to end) and `/Users/mandrii/.kiro/crew/scratch/703e934f/usability/kbd.mjs` (keyboard and reload checks). The files named `flow*.mjs` in the same folder are the exploration scripts I ran first.
- Four configurations, each run one after another with `__reset` first: laptop 1280x800 light, laptop dark, phone 390x844 (`isMobile`, `hasTouch`) light, phone dark. Screenshots are in `shots/` and named `<device>-<theme>-<step>.png`, for example `shots/phone-dark-07-expired.png`. Each run's accessibility snapshots are in `shots/<device>-<theme>.log`.
- I opened a "link from the email" as a new tab in the same browser, with a fresh 43-character token each time.
- I read only screenshots, accessibility snapshots, the DOM of the notification, and network responses.

All four configurations behaved the same way. The screenshot names below use `laptop-light`, and every step also exists for `laptop-dark`, `phone-light` and `phone-dark`.

## Answers

1. **Sign in: yes.** `/` redirects to the sign-in page (`01-signin`), which has one Email field and a button labelled "Email me a sign-in link". An empty or malformed address is stopped by the browser's own validation ("Please fill out this field." and "Please include an '@'…"). After I sent the form, the page changed to "Check your email". It named the address, said the link works once for 15 minutes, and said to open it in this browser (`02-sent`). Opening the link shows "Finish signing in" with one Sign in button (`03-finish`). Pressing it opens the Posts list (`04-posts`). The tab I signed in from still showed "Check your email" afterwards (`05-original-tab`).
2. **Used or expired link: yes, I could recover.** Both the used link and the expired link first show the normal "Finish signing in" page. After I pressed Sign in, they show "Link expired. This sign-in link has expired or was already used." with a "Get a new link" link (`06-used`, `07-expired`). That link leads back to the sign-in form with the email field empty (`08-get-new`). A new link then signed me in (`09-recovered`). A missing or malformed token shows the same "Link expired" page.
3. **Session ends while editing: partly.** Opening an existing post gave "Page not found" (`10-open-existing`, see Test-setup notes), so I started a new post instead (`11-typed`). After `__end-session`, pressing Save kept my title and body in the editor and showed "You're signed out. Sign in, then try again." with a "Sign in" link that opens a new tab (`12-save-signed-out`). The notification was still there 10 s later (`13-after-10s`). I signed in from that tab with a new link (`14-toast-signin-tab`, `15-link-tab`). Back in the editor, the text was intact and still marked "Unsaved changes" (`16-back-in-editor`). Pressing Save again no longer reported a sign-out, but it showed "Couldn't save the post. Try again." (`17-resave`). With this fake back end a new post never saves, even with a valid session (see Test-setup notes), so I could not confirm that the text is saved after signing in again. Reloading the editor with unsaved text triggers the browser's "leave page?" prompt (`kbd.mjs`).
4. **Sign out: yes.** Account (bottom-left rail on the laptop, top-right icon on the phone) opens a menu with Theme and "Sign out" (`18-account-menu`). Sign out goes to the sign-in page with "Signed out." (`19-signed-out`). Opening `/` afterwards redirects to sign-in.

## Problems

- **P2 – Recovering from a session end leaves three tabs and no sign that the original tab can save again.** Where: the editor, after the "You're signed out" notification. I expected to sign in and return to my post easily. Instead, "Sign in" opens a new sign-in tab, and the email link opens a third tab, which lands on Posts. The editor tab does not update: the old "You're signed out" notification stays until I press Save again (`16-back-in-editor`). Nothing tells me to go back to the first tab. On a phone, switching between tabs like this is harder.
- **P2 – Developer instructions on the sign-in screens.** Where: the sign-in, "Check your email" and signed-out pages, all sizes and themes (`01-signin`, `02-sent`). It says "Safari can't keep a sign-in on plain HTTP. Run `npm run wifi -w studio` and open https://MacBook-Pro.local:3002 instead." I expected owner-facing text only. A command line and a machine name mean nothing to a signed-out user and add noise to a one-field screen. This may be caused by running over plain HTTP on 127.0.0.1.
- **P3 – A bad link looks fine until you press Sign in.** Where: `/sign-in/link` with the used or expired token. "Finish signing in" looks the same for every link, and "Link expired" appears only after the extra press. A missing token also says "Link expired", although nothing expired.
- **P3 – "Link expired" uses one message for two causes.** The message "expired or was already used" doesn't say which happened. That matters when an already-used link may mean someone else opened it.
- **P3 – "Get a new link" makes you retype the email.** The field is empty on the form it opens (`08-get-new`).
- **P3 – The tab you asked for the link from stays on "Check your email".** After signing in from the link tab, the first tab doesn't change (`05-original-tab`), so you have two tabs open for the app.
- **P3 – Keyboard focus is lost after Save fails.** After pressing Save with Enter and getting the signed-out notification, focus moves to the page body. The notification's Sign in link is reachable with F6, or with Tab after passing every editor field (`kbd.mjs` output). The notification has `aria-hidden="true"` until it receives focus. Its text is also announced through a separate alert, so a screen reader hears the message but can't easily find the Sign in action.

## What worked well

- No text was lost. The editor kept the title and body through the failed save, a new sign-in in other tabs, and a retry. It also warns before a reload.
- The signed-out message is clear, says what to do, offers Sign in right in the notification, and stays until dismissed.
- The "Check your email" page names the address, the 15-minute lifetime, single use, and "same browser, this device".
- The expired-link page gives one obvious way forward.
- Sign out is easy to find, confirms "Signed out.", and protects `/` afterwards.
- The phone layout is tidy: a large Save button, tap targets of about 44 px, and the notification sits clear of the content. Dark mode is consistent and readable on every screen I saw.

## Test-setup notes (not judged as app problems)

- **After `__end-session`, the fake refuses every session until `__reset`.** After it was called, new links in the same or a brand-new browser led to "Your session has ended. Sign in again." (`/sign-in?ended=1`). To test recovery in task 3, I called `__reset` after the signed-out Save and before signing in again.
- **Existing posts and saving don't work with the fake.** Every existing post (Plans, Hello, Zebra) returns HTTP 404 "Page not found". Saving any new post, with or without title, body or tags, returns "Couldn't save the post. Try again." (the server response had `change: {ok:false, reason:"failed"}`) even with a valid session. So the final "save what you typed" step could not succeed here.
- The list shows "All 42 / Drafts 7 / Published 35" but only 3 rows. "Zebra" is dated 2 Jan 2027 10:00 and labelled "just now" while the clock said 1 Jan 2027. Both look like fake data.
- The Safari/HTTP notice above is probably caused by testing over plain HTTP.

Not checked: real Safari or WebKit, real email delivery, and a successful save after signing in again (the fake prevented it).

## Triage

No P0 or P1. Nothing was changed in this change because of the review; P2 and P3 items go to `docs/backlog.md`.

| Finding | Severity | Decision |
|---|---|---|
| Recovering from an ended session leaves the editor tab, the sign-in tab and the link tab open, and nothing sends the owner back to the editor | P2 | Backlog. Signing in in a new tab is deliberate (design.md §11: the editor's text must survive), and the toast says "Sign in, then try again", but the new tab could say "Signed in. Go back to your other tab", and the tab that asked for the link could notice the sign-in. |
| After a refused save, focus drops to the page | P2 | Backlog. Verified on the build: it happens after every failed save ("Couldn't save the post" too), because Save is disabled while it runs; it predates this change. F6 then Tab reaches the toast and its Sign in link. |
| The toast is `aria-hidden` until focused | -- | Not a problem: Base UI 1.10.0 sets `aria-hidden` on an urgent toast until it has focus (`ToastRoot.js`) and announces it through its own live region, so it isn't read twice. |
| The sign-in pages show `npm run wifi -w studio` and a machine name | -- | By design, and shown only over plain HTTP (design.md, risks: Safari refuses the `Secure` cookie there). The studio has one user, who runs it. The reviewer tested over HTTP. |
| A used or expired link looks valid until Sign in is pressed | -- | By design (design.md §9): mail scanners open links, so the page never spends or checks the token on open. |
| One message for expired, used and missing links | -- | By design: the API gives one answer for all of them, so a link can't be probed (specs/owner-auth). |
| "Get a new link" doesn't fill in the address | P3 | Not planned: the link page never learns the address, and keeping it would mean storing the owner's address in the browser for a page used about once a month. |
| The tab that asked for the link stays on "Check your email" | P3 | Backlog, with the P2 above. |
| The fake's posts 404 in the editor, new posts don't save, counts don't match the rows | -- | Test setup: the reviewer's studio pointed at the fake's read-only base API. Saving again after signing in is covered by `e2e/editor-signed-out.test.ts` ("signed in again, Save sends the earlier text and the toast goes") and by the owner's real check in task 4.4. |

## Rerun of task 3 (after the second code review)

The first review couldn't finish task 3: its studio pointed at the fake's read-only API, and the fake didn't give a new session after `__end-session`. After `7fcca48` it does. A new zero-context reviewer, with the same limits, repeated only that task against the fake's stateful `/actions` server (studio on 127.0.0.1:3231 with `API_URL=http://127.0.0.1:4031/actions`), for an existing post and a new one, at 1280x800 and 390x844, light and dark. Its report follows unchanged.


## How I tested

I drove Chromium with Playwright scripts: `/Users/mandrii/.kiro/crew/scratch/703e934f/usability2/run.mjs` for the main task and `/Users/mandrii/.kiro/crew/scratch/703e934f/usability2/variants.mjs` for the side checks, with the helpers in `lib.mjs`. I ran it at four settings: laptop (1280x800) light, laptop dark, phone (390x844, `isMobile`, `hasTouch`) light, and phone dark. I called `__reset` before each run and never during one.

Each run followed the same steps:

1. I signed in through the app: Sign in page, "Email me a sign-in link", then the link `/sign-in/link#<token>` in a new tab, then "Sign in".
2. **Existing post:**
   1. I opened "Plans", added a line `EDIT-<setting> learn Rust` to the body, called `__end-session` and pressed Save.
   2. I waited 8 s, then followed the app's own "Sign in" link in the error toast, which opens a new tab. I asked for a link there and opened the emailed link in another new tab.
   3. I went back to the editor tab, pressed Save, then reloaded the post.
3. **New post:** I used "New post", typed a title and body, and called `__end-session` before the first Save. I then pressed Save and did the same sign-in, Save and reload steps as for the existing post. Last, I checked the post list.

On the laptop in light mode I also checked four other things:

- Keyboard access to the toast.
- The Account menu.
- Leaving the editor with the "Posts" back link while signed out with unsaved text.
- Reloading while signed out with unsaved text.

Each step left a screenshot and its accessibility tree: `<setting>-NN-<step>.png` and `.aria.txt`, plus `<setting>.log`. The side checks are in `v-*.png` and `variants.log`.

## Answer

**Yes**, at all four settings. The text I typed was never lost when I used the path the app offers.

- **Save after the session ended.** The text stays in the editor and the status keeps saying "Unsaved changes". A toast appears at the bottom: "You're signed out. Sign in, then try again." with a "Sign in ↗" link and a close button. It was still there 8 s later. Screenshots: `laptop-light-03-save-signed-out.png`, `laptop-dark-03-save-signed-out.png`, `phone-light-03-save-signed-out.png`, `phone-dark-03-save-signed-out.png`.
- **Sign in from the toast.** The "Sign in" link opens the sign-in page in a new tab (`laptop-light-05-signin-tab.png`). The emailed link opens a third tab and lands on the Posts list (`laptop-light-08-link-tab-after.png`, `phone-light-08-link-tab-after.png`).
- **Back in the editor tab.** The text is still there and Save is enabled (`laptop-light-10-editor-back.png`, `phone-dark-10-editor-back.png`). Save then shows "Saved" (`*-11-saved-again.png`).
- **Reload.** After a reload the post body contains the new line at every setting (`laptop-light-12-reloaded.png`, `laptop-dark-12-reloaded.png`, `phone-light-12-reloaded.png`, `phone-dark-12-reloaded.png`).
- **New post first saved after the session ended.** This behaves the same way:
  - The first Save fails with the same toast, and the URL stays `/posts/new` with "Not saved yet" (`laptop-light-14-new-save-signed-out.png`, `phone-light-14-new-save-signed-out.png`).
  - After signing in, the title and body are still there (`laptop-light-16-new-editor-back.png`). Save creates the post, and the URL changes to `/posts/…0101` (`*-17-new-saved-again.png`).
  - After a reload the title and body are both there (`*-18-new-reloaded.png`).
  - The post list shows the post once, as a Draft (`laptop-light-19-list-end.png`). There was no duplicate.

## Problems

- **P2: after signing in again, nothing leads you back to your unsaved work, and you end up with three tabs.**
  - Where: the emailed link's tab and the editor tab.
  - Expected: after signing in, I would be taken back to the post, or told to go back to the tab with my text.
  - What happened:
    - The emailed link's tab opens on the Posts list (`laptop-light-08-link-tab-after.png`). The "Plans" row there still shows the old "Updated 4 days ago", so the unsaved edit appears nowhere.
    - The tab opened from the toast stays on "Check your email" even after sign-in succeeds (`laptop-light-09-signin-tab-after-link.png`).
    - Someone who opens "Plans" from the list in the new tab sees the old text and may think the edit is gone. The text actually survives only in the first tab.
    - On a phone, switching between three tabs is harder still.
- **P2: the editor tab does not notice that you are signed in again.**
  - Where: the editor, after signing in in another tab.
  - Expected: the "signed out" toast goes away, or something like "Signed in again, press Save" appears.
  - What happened: the red "You're signed out. Sign in, then try again." toast is still on screen with its "Sign in" link (`laptop-light-10-editor-back.png`, `laptop-light-16-new-editor-back.png`). Nothing says it is now safe to press Save. Pressing it worked.
- **P2: a reload or closed tab while signed out loses the unsaved text, and it is not kept anywhere for later.**
  - Where: the editor, signed out, with unsaved changes.
  - Expected: after signing in and reopening the post, an offer to restore what I had typed.
  - What happened:
    - The app does warn. The in-app "Posts" back link shows "Leave without saving? Your changes to "Plans" will be lost." (`v-03-leave-click.png`). A reload raises the browser's "leave page" prompt.
    - If you leave anyway, the page becomes "Sign in" with "Your session has ended. Sign in again." (`v-04-reload-signed-out.png`).
    - After signing in and reopening "Plans", the body was only "Ideas for 2027", with no offer to restore (`v-05-reopened-after-reload.png`).
    - The tab that was reloaded stayed on the sign-in page (`variants.log`).
    - The toast text does not say that the text stays safe only as long as the tab stays open.
- **P3: developer instructions appear on the sign-in page.**
  - Where: the Sign in and "Check your email" screens, at every setting.
  - Expected: no setup instructions for the owner here.
  - What happened: a box says "Safari can't keep a sign-in on plain HTTP. Run `npm run wifi -w studio` and open https://MacBook-Pro.local:3002 instead." (`v-04-reload-signed-out.png`, `laptop-light-09-signin-tab-after-link.png`). This may be a deliberate aid for this local HTTP build. To a first-time user it looks like a terminal command.
- **P3: the toast's Sign in link is a long way away by keyboard.**
  - Where: the editor after a failed Save, laptop.
  - Expected: focus moves to the toast, or the toast can be reached with a shortcut.
  - What happened:
    - Focus went to the page body. It took 10 Tab presses to reach "Sign in (opens in a new tab)" (`variants.log`).
    - While the toast is not focused or hovered, it is marked `aria-hidden="true"`, so its "Sign in" link does not show in the accessibility tree (`laptop-light-03-save-signed-out.aria.txt`). A separate alert region does announce the message text.
    - The Account menu offers only the theme and "Sign out", with no "Sign in" (`v-02-account-menu.png`). If the toast is dismissed, reloading is the only way back to the sign-in page, and a reload loses the text (see the previous P2).

## What worked well

- No text was ever lost on the path the app offers: at all four settings, for both the existing and the new post.
- The failed Save is honest. The status stays "Unsaved changes", nothing pretends to be saved, and the toast does not time out.
- The toast's message is short and says what to do. Its "Sign in" link opens a new tab, so the editor tab keeps the text, and it is marked "(opens in a new tab)" for screen readers.
- The sign-in screens are clear. "It works once, for 15 minutes" and "Open the link on this device, in this browser. It opens a new tab." set the right expectations. A reload after the session ended shows "Your session has ended. Sign in again."
- The new post was created exactly once after the retry, with its slug ("new-laptop-light") and the "Not saved yet" hint shown beforehand.
- Leaving with unsaved changes asks first, with an in-app dialog and the browser's prompt on reload.
- Phone layout and dark mode: Save, the status line and the toast all stay readable and reachable at 390 px in both themes (`phone-dark-03-save-signed-out.png`, `phone-light-14-new-save-signed-out.png`).

## Test-setup notes (not app problems)

- There is no real email. I opened the sign-in link directly in a new tab, which is what the app says the email link does.
- A real expiry would happen on its own. I ended the session with `__end-session` right after typing.
- Tab switching was done by script (`bringToFront`). A real user on a phone would use the browser's tab switcher, which is likely harder than what I simulated.
- I did not check what Publish does while signed out beyond seeing that its confirm dialog opens (`v-01-publish-signed-out.png`). I did not test real Safari or a real screen reader.

### Triage of the rerun

Task 3 now passes: the text survives the ended session and is saved after signing in again, also after a reload, and a new post is created once. No P0 or P1.

| Finding | Severity | Decision |
|---|---|---|
| Nothing leads back to the editor after signing in; three tabs | P2 | Backlog, the cross-tab item from the first review. |
| The editor doesn't notice the new sign-in; the toast stays | P2 | Backlog, added to that item: by design the next accepted action closes the toast; the editor could also close it when another tab signs in. |
| A reload or a closed tab while signed out loses the text | P2 | Already in the backlog (design.md §11: keeping a draft across a reload); the browser asks before leaving. |
| Developer instructions on the sign-in page | P3 | By design, over plain HTTP only (triage above). |
| The toast's Sign in is hard to reach by keyboard | P3 | The focus item already in the backlog; Base UI's `aria-hidden` as triaged above. |
