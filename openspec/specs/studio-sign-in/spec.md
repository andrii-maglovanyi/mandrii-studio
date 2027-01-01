# studio-sign-in Specification

## Purpose

How the owner signs in to the studio and out again, how the studio carries the session to the API, and what the studio does when a session has ended.

## Requirements

### Requirement: Studio pages need a session
A `GET` or `HEAD` request for any studio page except `/sign-in` and `/sign-in/link`, without a `__Host-session` cookie, SHALL be redirected to `/sign-in` without calling the API. Other methods, such as a Server Action's `POST`, SHALL pass through, so the action can answer as signed out. This redirect is a convenience; the API's session check is what protects the data.

#### Scenario: No cookie
- **WHEN** a browser without the session cookie opens `/` or `/posts/{id}`
- **THEN** it lands on `/sign-in`, and the API receives no request

#### Scenario: Sign-in pages
- **WHEN** a browser without the session cookie opens `/sign-in`
- **THEN** the sign-in page shows, with its styles, and no redirect

#### Scenario: An action without the cookie
- **WHEN** a Server Action `POST` arrives without the session cookie
- **THEN** it is not redirected

### Requirement: An ended session leads to sign-in
When the API answers 401 to a page's request, the studio SHALL redirect to `/sign-in`, which then says "Your session has ended. Sign in again.", and SHALL NOT show the error page. The sign-in page's notes SHALL depend only on which query parameter is present, never on its value.

#### Scenario: Session ended between visits
- **WHEN** the owner's cookie names a session the API no longer accepts and the owner opens `/`
- **THEN** the browser lands on `/sign-in`, which shows that message

#### Scenario: A note with a crafted value
- **WHEN** a browser opens `/sign-in?ended=https://evil.example`
- **THEN** the page shows "Your session has ended. Sign in again.", stays on `/sign-in`, its visible text and its links, sources, form actions and meta content don't contain `evil.example`, and the browser makes no request to it

#### Scenario: The API fails otherwise
- **WHEN** the API answers 500 to the list request
- **THEN** the error page shows as before, not the sign-in page

### Requirement: The session cookie
After sign-in the studio SHALL set the cookie `__Host-session` to the session token, with `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` and an expiry at the session's `expiresAt`. Every API call the studio makes for a page or an action SHALL send the token as `Authorization: Bearer <token>`. The token SHALL NOT appear in any page's HTML or script data.

#### Scenario: Cookie attributes
- **WHEN** the owner signs in
- **THEN** the browser holds `__Host-session` with those attributes, and `document.cookie` doesn't include it

#### Scenario: Forwarded
- **WHEN** the signed-in owner opens `/`, opens a post and saves it
- **THEN** each of the API requests carries `Authorization: Bearer` with the cookie's token

#### Scenario: Cookie past its expiry
- **WHEN** the session's `expiresAt` has passed and the owner opens `/`
- **THEN** the browser sends no cookie, the studio redirects to `/sign-in`, and the API receives no request

### Requirement: Sign-in page
`/sign-in` SHALL show the heading "Sign in", an email field and the button "Email me a sign-in link". After the API accepts the request, the page SHALL say "Check your email", name the address, say the link works for 15 minutes and "Open the link on this device, in this browser. It opens a new tab.", move focus to that heading, and offer the button "Use a different address", which shows the form again with focus in the field. The browser SHALL check the address's format before sending.

#### Scenario: Link requested
- **WHEN** the owner enters `owner@example.com` and presses the button
- **THEN** the API receives `{"email": "owner@example.com"}`, the page says "Check your email" and names `owner@example.com`, and focus is on that heading

#### Scenario: Different address
- **WHEN** the owner presses "Use a different address"
- **THEN** the form shows again with the address in the field and focus in it

#### Scenario: Not an address
- **WHEN** the owner enters `owner` and presses the button
- **THEN** the field shows a problem, and the API receives nothing

#### Scenario: Served over plain HTTP
- **WHEN** the sign-in page is served over plain HTTP (the default commands on 127.0.0.1), where Safari refuses the `Secure` session cookie
- **THEN** it also says "Safari can’t keep a sign-in on plain HTTP." and to run `npm run wifi -w studio` and open its Wi-Fi address from `studio/README.md`; served over HTTPS it doesn't

### Requirement: An address the API refuses is a field problem
An address the API refuses with a 400 naming `email` SHALL show under the field as "Use a full email address, like name@example.com.", with focus in the field. A long address SHALL wrap inside the page wherever it is shown.

#### Scenario: An address only the API refuses
- **WHEN** the owner enters `owner@localhost` and the API answers 400 naming `email`
- **THEN** the field shows "Use a full email address, like name@example.com." and has focus, and no other message shows

#### Scenario: A long address
- **WHEN** the owner requests a link for an address of 120 characters at 375 CSS pixels wide
- **THEN** "Check your email" shows the whole address and the page doesn't scroll sideways

### Requirement: One sign-in request at a time
Until the page's script runs, the email form's button SHALL be disabled, with a `<noscript>` note that sign-in needs JavaScript. While a link is being requested the button SHALL read "Sending…", and while a link is being used "Signing in…"; each SHALL keep focus, be marked `aria-disabled`, announce the state politely, and send nothing more on a click, Enter or a repeated submit.

#### Scenario: Pressed before the form is ready
- **WHEN** the sign-in page's script is slow to start and the owner submits the form at once
- **THEN** nothing is sent, and the button is disabled until the script runs

#### Scenario: Double press on the form
- **WHEN** the owner double-clicks "Email me a sign-in link" while the API holds the answer
- **THEN** the API receives one request, the button reads "Sending…" and keeps focus until the answer, and pressing Enter meanwhile sends nothing

#### Scenario: Double press on the link page
- **WHEN** the owner double-clicks "Sign in" while the API holds the answer
- **THEN** the API receives one request, and the page never shows the expired-link message

### Requirement: Sign-in page failures
When requesting a link fails, the sign-in page SHALL keep the address, return focus to the field, and say why in a polite live region that is present from the first render and describes the field: a 429 says "Too many sign-in emails. Try again in N minutes." with N from `Retry-After` rounded up ("1 minute" for one); a 503, a network failure or a timeout says "Couldn't send the sign-in email. Try again later."

#### Scenario: Rate limited
- **WHEN** the API answers 429 with `Retry-After: 540`
- **THEN** the page says "Too many sign-in emails. Try again in 9 minutes.", the field still holds the address, and focus is in it

#### Scenario: API down
- **WHEN** the API can't be reached
- **THEN** the page says "Couldn't send the sign-in email. Try again later."

### Requirement: The link page asks before signing in
`/sign-in/link` SHALL have the heading "Finish signing in" and say "Sign in to this browser on this device.". It SHALL read the token from the address's fragment, keep it for the tab (session storage) and remove the fragment from the address bar. Its "Sign in" button SHALL be disabled until the token has been read, and only pressing it SHALL send the token to the API. On success the studio SHALL set the session cookie, forget the kept token and open `/`.

#### Scenario: Opened, not pressed
- **WHEN** a browser opens the link and does nothing else
- **THEN** the API receives no request, and the address bar shows `/sign-in/link` without the token

#### Scenario: Pressed before the page is ready
- **WHEN** the page's script is slow to start and the owner presses "Sign in" at once
- **THEN** the button is disabled until the token is read, and the link is not spent

#### Scenario: Reloaded before pressing
- **WHEN** the owner opens the link, the tab reloads, and the owner presses "Sign in"
- **THEN** the token is sent and the owner is signed in

#### Scenario: Pressed
- **WHEN** the owner opens a fresh link and presses "Sign in"
- **THEN** the studio sets the session cookie, shows the post list, and the tab no longer holds the token

### Requirement: A failed link request can be retried
When using the link fails for any reason other than a 400 (a 5xx, a timeout, no answer), the link page SHALL say "Couldn't sign in. Try again." in a polite live region, keep the token, enable "Sign in" again and return focus to it. A retry signs in when the API never used the link; when the API used it but its answer was lost (a timeout after it answered), the retry gets the 400 and the page says "Link expired", from which the owner requests a new link.

#### Scenario: API down
- **WHEN** the owner presses "Sign in" and the API answers 503
- **THEN** the page says "Couldn't sign in. Try again.", focus is on "Sign in", and pressing it again after the API recovers signs the owner in

### Requirement: A bad link says so
A missing, invalid, used or expired token on the link page SHALL show the heading "Link expired" with "This sign-in link has expired or was already used." and a link to `/sign-in`, move focus to that heading, and forget the kept token.

#### Scenario: Used link
- **WHEN** the owner presses "Sign in" on a link already used
- **THEN** the page says the link has expired or was already used, focus is on its heading, it links to `/sign-in`, no cookie is set, and a reload shows the same message

#### Scenario: No token
- **WHEN** a browser opens `/sign-in/link` with no fragment and nothing kept
- **THEN** the "Link expired" heading shows at once, and the API receives no request

### Requirement: Sign out
The Account menu SHALL offer "Sign out". Choosing it SHALL end the session in the API, expire the cookie with `Secure`, `HttpOnly`, `SameSite=Lax` and `Path=/` (a `__Host-` cookie can't be removed otherwise), and show `/sign-in` with "Signed out.". While it runs, the Account button SHALL be named "Account, signing out…" with `aria-busy`, and a second choice SHALL send nothing. If the API can't end the session within 2 seconds, the cookie SHALL still be expired.

#### Scenario: Sign out
- **WHEN** the owner chooses Sign out on `/`
- **THEN** the API receives `DELETE /auth/session` with the token, the response's `Set-Cookie` expires `__Host-session` with `Secure` and `Path=/`, the browser no longer holds it, and the page shows "Signed out."

#### Scenario: API down
- **WHEN** the owner chooses Sign out and the API can't be reached
- **THEN** the cookie is gone and the page shows `/sign-in`

### Requirement: Sign out from the editor
In the editor at a laptop width, Sign out SHALL wait for a running save, publication or first creation of a new post (after a creation it signs out only when nothing remains unsaved once the created post is adopted; otherwise it asks), and with unsaved changes SHALL first ask as leaving does, with the confirm button "Sign out". Cancel SHALL return focus to the Account button.

#### Scenario: Unsaved changes, Cancel
- **WHEN** the owner has unsaved changes in the editor at 1280 CSS pixels wide, chooses Sign out and presses Cancel
- **THEN** the API receives no sign-out, the cookie stays, the text is in place, and focus is on the Account button

#### Scenario: Unsaved changes, Leave
- **WHEN** the owner has unsaved changes in the editor at 1280 CSS pixels wide, chooses Sign out and confirms leaving
- **THEN** the API receives `DELETE /auth/session`, the cookie is gone and the page shows "Signed out."

#### Scenario: During a save
- **WHEN** the owner chooses Sign out while a save is running, types another word, and the save then succeeds
- **THEN** the leave dialog opens, because the new word is unsaved, and the API has received no sign-out

#### Scenario: During a first save
- **WHEN** the owner chooses Sign out while a new post is being created, and the creation succeeds with nothing left unsaved
- **THEN** the studio signs out and shows "Signed out."

#### Scenario: First save with its tags refused
- **WHEN** the owner chooses Sign out while a new post with a tag is being created, the creation succeeds and the tags request fails
- **THEN** the leave dialog opens with "Sign out", because the tag is unsaved, and the API has received no sign-out

#### Scenario: During a first save that fails
- **WHEN** the owner chooses Sign out while a new post is being created, and the creation fails
- **THEN** the leave dialog opens with "Sign out", and the API has received no sign-out

#### Scenario: Confirm wording
- **WHEN** the leave dialog opens for Sign out
- **THEN** its confirm button reads "Sign out", not "Leave"

### Requirement: An action after the session ended keeps the work
When the studio finds the session ended during a save, publish, unpublish, delete or tag change, it SHALL send no later request of that action, keep what the API had already accepted, undo only an optimistic change it didn't, keep still-unsaved values as unsaved, and show one toast "You're signed out. Sign in, then try again." until dismissed, with a link "Sign in (opens in a new tab)" to `/sign-in` in a new tab. Each refusal SHALL announce it again; the next accepted action SHALL remove it.

#### Scenario: Cookie gone while the editor is open
- **WHEN** the session cookie is removed while the editor is open and the owner saves
- **THEN** the API receives no request, the edit is kept as unsaved, and the toast shows

#### Scenario: Save after the session ended
- **WHEN** the owner edits a post's body and saves after the session has ended
- **THEN** the body keeps the edit, "Unsaved changes" still shows, and the toast offers "Sign in (opens in a new tab)"

#### Scenario: Signing in from the toast
- **WHEN** the owner signs in in the new tab, returns and saves again
- **THEN** the save succeeds with the text typed before

#### Scenario: Signed out in another tab
- **WHEN** the owner signs out in tab B, then saves an edit in tab A
- **THEN** tab A keeps the edit as unsaved and shows the signed-out toast

#### Scenario: Fields saved, tags refused
- **WHEN** the owner changes a post's body and tags and saves, the change request succeeds and the tags request gets 401
- **THEN** the body counts as saved, the tags still count as unsaved, and the toast shows

#### Scenario: Change refused, tags not sent
- **WHEN** the owner changes a post's body and tags and saves, and the change request gets 401
- **THEN** the API receives no tags request

#### Scenario: New post created, tags refused
- **WHEN** the owner saves a new post with a tag, the create succeeds and the tags request gets 401
- **THEN** the editor stays on screen without a page load, the address (built only from the post's UUID) and the page title become the created post's, the editor is headed as that post (not "New post"), its slug, title and body count as saved as the API stored them, the tag still counts as unsaved, and the toast shows

#### Scenario: Created with a slug the API chose
- **WHEN** the create of an untitled new post succeeds with a slug the API generated, its tags request gets 401, and the owner signs in again and saves
- **THEN** the save sends the tags and no slug

#### Scenario: The next save after a kept-in-place post
- **WHEN** the editor kept a created post in place, and the owner saves again
- **THEN** the fields are read-only while that save runs, as for a first save, and afterwards the text is unchanged, focus is back where it was and the save's toast still shows

#### Scenario: New post created, publication refused
- **WHEN** the owner chooses Publish on a new post, the create succeeds and the publication request gets 401
- **THEN** the editor stays on screen at the created draft's address, the status reads "Draft", and the toast shows

#### Scenario: Saved, then publication refused
- **WHEN** the owner confirms "Save and publish", the save succeeds and the publication request gets 401
- **THEN** the changes count as saved, the status still reads "Draft", and the toast shows

#### Scenario: Unpublish from the editor
- **WHEN** the owner confirms Unpublish on "Hello" after the session has ended
- **THEN** the status still reads "Published" and the toast shows

#### Scenario: Delete from the list
- **WHEN** the owner deletes a post from the list after the session has ended
- **THEN** the row comes back and the toast shows, until dismissed

#### Scenario: Several refused row actions
- **WHEN** three row actions get 401 one after another
- **THEN** one signed-out toast is shown, not three, and it is announced each time

#### Scenario: Cleared by a success
- **WHEN** the owner signs in in another tab and then publishes a post from the list
- **THEN** the signed-out toast is gone and `Published "Plans".` shows

#### Scenario: Toast on a phone
- **WHEN** the toast shows 375 CSS pixels wide, also at 200% text
- **THEN** its Sign in link and Dismiss button are at least 44 by 44 CSS pixels, and its text wraps inside it
