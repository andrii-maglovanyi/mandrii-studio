# Spec Delta

## Purpose

How the owner signs in to the studio and out again, how the studio carries the session to the API, and what the studio does when a session has ended.

## ADDED Requirements

### Requirement: Studio pages need a session
A `GET` or `HEAD` request for any studio page except `/sign-in` and `/sign-in/link`, without a `__Host-session` cookie, SHALL be redirected to `/sign-in` without calling the API. Other methods, such as a Server Action's `POST`, SHALL pass through, so the action can answer as signed out. This redirect is a convenience; the API's session check is what protects the data.

#### Scenario: No cookie
- **WHEN** a browser without the session cookie opens `/` or `/posts/{id}`
- **THEN** it lands on `/sign-in`, and the API receives no request

#### Scenario: Sign-in pages
- **WHEN** a browser without the session cookie opens `/sign-in`
- **THEN** the sign-in page shows, with its styles, and no redirect

#### Scenario: An action without the cookie
- **WHEN** the session cookie is removed while the editor is open and the owner saves
- **THEN** the save's request is not redirected, the API receives no request, and the editor shows the signed-out toast

### Requirement: An ended session leads to sign-in
When the API answers 401 to a page's request, the studio SHALL redirect to `/sign-in`, which then says "Your session has ended. Sign in again.", and SHALL NOT show the error page.

#### Scenario: Session ended between visits
- **WHEN** the owner's cookie names a session the API no longer accepts and the owner opens `/`
- **THEN** the browser lands on `/sign-in`, which shows that message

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
`/sign-in` SHALL show the heading "Sign in", an email field and the button "Email me a sign-in link". After the API accepts the request, the page SHALL say "Check your email", name the address, say the link works for 15 minutes, move focus to that heading, and offer the button "Use a different address", which shows the form again with focus in the field. The browser SHALL check the address's format before sending.

#### Scenario: Link requested
- **WHEN** the owner enters `owner@example.com` and presses the button
- **THEN** the API receives `{"email": "owner@example.com"}`, the page says "Check your email" and names `owner@example.com`, and focus is on that heading

#### Scenario: Different address
- **WHEN** the owner presses "Use a different address"
- **THEN** the form shows again with the address in the field and focus in it

#### Scenario: Not an address
- **WHEN** the owner enters `owner` and presses the button
- **THEN** the field shows a problem, and the API receives nothing

### Requirement: One sign-in request at a time
While a link is being requested, the button SHALL read "Sending…" and be disabled; while a link is being used, the "Sign in" button SHALL read "Signing in…" and be disabled. A second press SHALL send nothing.

#### Scenario: Double press on the form
- **WHEN** the owner double-clicks "Email me a sign-in link" while the API holds the answer
- **THEN** the API receives one request, and the button reads "Sending…" until the answer

#### Scenario: Double press on the link page
- **WHEN** the owner double-clicks "Sign in" while the API holds the answer
- **THEN** the API receives one request, and the page never shows the expired-link message

### Requirement: Sign-in page failures
When requesting a link fails, the sign-in page SHALL keep the address, return focus to the field, and say why in a polite live region: a 429 says "Too many sign-in emails. Try again in N minutes." with N from `Retry-After` rounded up; a 503, a network failure or a timeout says "Couldn't send the sign-in email. Try again later."

#### Scenario: Rate limited
- **WHEN** the API answers 429 with `Retry-After: 540`
- **THEN** the page says "Too many sign-in emails. Try again in 9 minutes.", the field still holds the address, and focus is in it

#### Scenario: API down
- **WHEN** the API can't be reached
- **THEN** the page says "Couldn't send the sign-in email. Try again later."

### Requirement: The link page asks before signing in
`/sign-in/link` SHALL read the token from the address's fragment, keep it for the tab (session storage), remove the fragment from the address bar, and show the button "Sign in". Only pressing it SHALL send the token to the API. On success the studio SHALL set the session cookie, forget the kept token and open `/`.

#### Scenario: Opened, not pressed
- **WHEN** a browser opens the link and does nothing else
- **THEN** the API receives no request, and the address bar shows `/sign-in/link` without the token

#### Scenario: Reloaded before pressing
- **WHEN** the owner opens the link, the tab reloads, and the owner presses "Sign in"
- **THEN** the token is sent and the owner is signed in

#### Scenario: Pressed
- **WHEN** the owner opens a fresh link and presses "Sign in"
- **THEN** the studio sets the session cookie, shows the post list, and the tab no longer holds the token

### Requirement: A bad link says so
A missing, invalid, used or expired token on the link page SHALL show the heading "Link expired" with "This sign-in link has expired or was already used." and a link to `/sign-in`, move focus to that heading, and forget the kept token.

#### Scenario: Used link
- **WHEN** the owner presses "Sign in" on a link already used
- **THEN** the page says the link has expired or was already used, focus is on its heading, it links to `/sign-in`, no cookie is set, and a reload shows the same message

#### Scenario: No token
- **WHEN** a browser opens `/sign-in/link` with no fragment and nothing kept
- **THEN** the "Link expired" heading shows at once, and the API receives no request

### Requirement: Sign out
The Account menu SHALL offer "Sign out". Choosing it SHALL end the session in the API, delete the cookie and show `/sign-in` with "Signed out.". If the API can't end the session within 2 seconds, the studio SHALL still delete the cookie and sign out. In the editor (a laptop width; the phone editor has no Account menu), Sign out chosen during a save SHALL wait for it, and with unsaved changes SHALL first ask as leaving does and sign out only when the owner confirms.

#### Scenario: Sign out
- **WHEN** the owner chooses Sign out on `/`
- **THEN** the API receives `DELETE /auth/session` with the token, the cookie is gone, and the page shows "Signed out."

#### Scenario: API down
- **WHEN** the owner chooses Sign out and the API can't be reached
- **THEN** the cookie is gone and the page shows `/sign-in`

#### Scenario: Unsaved changes, Cancel
- **WHEN** the owner has unsaved changes in the editor at 1280 CSS pixels wide, chooses Sign out and presses Cancel
- **THEN** the API receives no sign-out, the cookie stays, and the text is in place

#### Scenario: Unsaved changes, Leave
- **WHEN** the owner has unsaved changes in the editor at 1280 CSS pixels wide, chooses Sign out and confirms leaving
- **THEN** the API receives `DELETE /auth/session`, the cookie is gone and the page shows "Signed out."

#### Scenario: During a save
- **WHEN** the owner chooses Sign out while a save is running, and the save succeeds with nothing left unsaved
- **THEN** the sign-out request is sent only after the save's answer, and no dialog opens

### Requirement: An action after the session ended keeps the work
When the studio finds the session ended during a save, publish, unpublish, delete or tag change, it SHALL keep every change the API had already accepted, undo only an optimistic change the API didn't accept, keep the editor's still-unsaved values and their unsaved state, and show the toast "You're signed out. Sign in, then try again." It SHALL stay until dismissed, and its link, named "Sign in (opens in a new tab)", SHALL open `/sign-in` in a new tab.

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

#### Scenario: New post created, tags refused
- **WHEN** the owner saves a new post with a tag, the create succeeds and the tags request gets 401
- **THEN** the editor stays on screen without a page load, the address becomes the created post's, the tag still counts as unsaved, and the toast shows

#### Scenario: Saved, then publication refused
- **WHEN** the owner confirms "Save and publish", the save succeeds and the publication request gets 401
- **THEN** the changes count as saved, the status still reads "Draft", and the toast shows

#### Scenario: Unpublish from the editor
- **WHEN** the owner confirms Unpublish on "Hello" after the session has ended
- **THEN** the status still reads "Published" and the toast shows

#### Scenario: Delete from the list
- **WHEN** the owner deletes a post from the list after the session has ended
- **THEN** the row comes back and the toast shows, until dismissed
