# Spec Delta

## Purpose

How the owner signs in to the studio and out again, how the studio carries the session to the API, and what the studio does when a session has ended.

## ADDED Requirements

### Requirement: Studio pages need a session
Every studio page except `/sign-in` and `/sign-in/link` SHALL, when the request has no `__Host-session` cookie, redirect to `/sign-in` without calling the API. This redirect is a convenience; the API's session check is what protects the data.

#### Scenario: No cookie
- **WHEN** a browser without the session cookie opens `/` or `/posts/{id}`
- **THEN** it lands on `/sign-in`, and the API receives no request

#### Scenario: Sign-in pages
- **WHEN** a browser without the session cookie opens `/sign-in`
- **THEN** the sign-in page shows, with no redirect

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

### Requirement: Sign-in page
`/sign-in` SHALL show the heading "Sign in", an email field and the button "Email me a sign-in link". After the API accepts the request, the page SHALL say "Check your email", name the address, say the link works for 15 minutes, and offer "Use a different address", which shows the form again. The browser SHALL check the address's format before sending.

#### Scenario: Link requested
- **WHEN** the owner enters `owner@example.com` and presses the button
- **THEN** the API receives `{"email": "owner@example.com"}`, and the page says "Check your email" and names `owner@example.com`

#### Scenario: Not an address
- **WHEN** the owner enters `owner` and presses the button
- **THEN** the field shows a problem, and the API receives nothing

### Requirement: Sign-in page failures
When requesting a link fails, the sign-in page SHALL keep the address and say why in a polite live region: a 429 says "Too many sign-in emails. Try again in N minutes." with N from `Retry-After` rounded up; a 503, a network failure or a timeout says "Couldn't send the sign-in email. Try again later."

#### Scenario: Rate limited
- **WHEN** the API answers 429 with `Retry-After: 540`
- **THEN** the page says "Too many sign-in emails. Try again in 9 minutes." and the field still holds the address

#### Scenario: API down
- **WHEN** the API can't be reached
- **THEN** the page says "Couldn't send the sign-in email. Try again later."

### Requirement: The link page asks before signing in
`/sign-in/link` SHALL read the token from the address's fragment, remove the fragment from the address bar, and show the button "Sign in". Only pressing it SHALL send the token to the API. On success the studio SHALL set the session cookie and open `/`. A missing, invalid, used or expired token SHALL show "This sign-in link has expired or was already used." with a link to `/sign-in`.

#### Scenario: Opened, not pressed
- **WHEN** a browser opens the link and does nothing else
- **THEN** the API receives no request, and the address bar shows `/sign-in/link` without the token

#### Scenario: Pressed
- **WHEN** the owner opens a fresh link and presses "Sign in"
- **THEN** the studio sets the session cookie and shows the post list

#### Scenario: Used link
- **WHEN** the owner presses "Sign in" on a link already used
- **THEN** the page says the link has expired or was already used and links to `/sign-in`, and no cookie is set

### Requirement: Sign out
The Account menu SHALL offer "Sign out". Choosing it SHALL end the session in the API, delete the cookie and show `/sign-in` with "Signed out.". If the API can't end the session, the studio SHALL still delete the cookie and sign out. With unsaved changes in the editor, Sign out SHALL first ask as leaving does.

#### Scenario: Sign out
- **WHEN** the owner chooses Sign out on `/`
- **THEN** the API receives `DELETE /auth/session` with the token, the cookie is gone, and the page shows "Signed out."

#### Scenario: API down
- **WHEN** the owner chooses Sign out and the API can't be reached
- **THEN** the cookie is gone and the page shows `/sign-in`

#### Scenario: Unsaved changes
- **WHEN** the owner has unsaved changes in the editor and chooses Sign out
- **THEN** the leave dialog asks first, and Cancel keeps the owner signed in with the text in place

### Requirement: An action after the session ended keeps the work
When the API answers 401 to a save, publish, unpublish, delete or tag change, the studio SHALL change nothing on screen except to undo an optimistic change, keep the editor's text and its unsaved state, and show a toast "You're signed out. Sign in, then try again." whose "Sign in" link opens `/sign-in` in a new tab.

#### Scenario: Save after the session ended
- **WHEN** the owner edits a post's body and saves after the session has ended
- **THEN** the body keeps the edit, "Unsaved changes" still shows, and the toast offers "Sign in" opening a new tab

#### Scenario: Signing in from the toast
- **WHEN** the owner signs in in the new tab, returns and saves again
- **THEN** the save succeeds with the text typed before

#### Scenario: Delete from the list
- **WHEN** the owner deletes a post from the list after the session has ended
- **THEN** the row comes back and the toast shows
