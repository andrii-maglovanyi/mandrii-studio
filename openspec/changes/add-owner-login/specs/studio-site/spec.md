# Spec Delta

## MODIFIED Requirements

### Requirement: The studio listens only on this machine
The studio's development and production commands SHALL listen on `127.0.0.1` only, on port 3002 unless `PORT` names another. The separate Wi-Fi command SHALL serve the production build, never the development server, on every IPv4 and IPv6 address of the machine over HTTPS only, with the certificate and key from the repo's ignored `certs/` folder, and SHALL refuse to start without them.

#### Scenario: Started from the repo
- **WHEN** the owner runs the studio's development or production command without `PORT`
- **THEN** it answers at `http://127.0.0.1:3002`

#### Scenario: Reached from another address
- **WHEN** a client connects to the studio's port on any of the machine's addresses other than `127.0.0.1`, while the development or production command runs
- **THEN** the connection is refused

#### Scenario: Wi-Fi command
- **WHEN** the owner runs the Wi-Fi command with the certificate files in place and `STUDIO_HOST=MacBook-Pro.local`
- **THEN** a phone on the same network opens `https://MacBook-Pro.local:3002`, over IPv4 or IPv6, and gets the sign-in page, plain `http://` on that port gets no page, and development endpoints such as `/__nextjs_launch-editor` don't exist

#### Scenario: No certificate
- **WHEN** the owner runs the Wi-Fi command without the certificate files
- **THEN** it exits with a message naming the missing files and how to make them, and nothing listens

### Requirement: Only local host names are served
The studio SHALL answer a request only when its `Host`, with any port removed and lower-cased, is exactly `127.0.0.1`, `localhost` or the name in `STUDIO_HOST`. Any other `Host` SHALL get status 421 with a short plain-text body and SHALL NOT reach a page or the API, so a web page in the owner's browser can't read the studio by pointing its own domain at the studio's address (DNS rebinding).

#### Scenario: Local host name
- **WHEN** a client sends `GET /` with `Host: 127.0.0.1:3002` or `Host: localhost:3002`
- **THEN** the studio answers as usual

#### Scenario: Configured host name
- **WHEN** `STUDIO_HOST` is `MacBook-Pro.local` and a client sends `GET /sign-in` with `Host: macbook-pro.local:3002`, `Host: MacBook-Pro.local:3002` or `Host: LOCALHOST:3002`
- **THEN** the studio answers as usual

#### Scenario: Other host name
- **WHEN** a client connected to 127.0.0.1 sends `GET /` with `Host: evil.example:3002`
- **THEN** the studio responds 421, and the API receives no request

#### Scenario: Names that only contain a local name
- **WHEN** a client sends `Host: localhost.evil.example`, `127.0.0.1.evil.example` or `macbook-pro.local.evil.example`
- **THEN** the studio responds 421

### Requirement: Studio navigation
At 1024 CSS pixels and wider, every studio page except the sign-in pages SHALL show the studio's sections as links in a vertical rail at the left edge, each with an icon and a label, the current one marked; the studio's mark at its top SHALL NOT be a link, and the Account menu's button, labelled "Account", SHALL be at its foot, outside the section navigation. The only section is Posts (`/` and the editor), so narrower screens SHALL show no section navigation.

#### Scenario: Rail on a laptop
- **WHEN** `/` is shown 1280 CSS pixels wide
- **THEN** a navigation landmark at the left holds a "Posts" link to `/` with an icon, marked with `aria-current="page"`, and no other link, and the "Account" button is at the bottom of the rail

#### Scenario: Rail in the editor
- **WHEN** `/posts/new` or `/posts/{id}` is shown 1280 CSS pixels wide
- **THEN** the rail's "Posts" link is marked as the current section with `aria-current="true"` and its orange tile, not with `aria-current="page"`

#### Scenario: Navigation on the 404 page
- **WHEN** the owner opens an address the studio doesn't have, 1280 CSS pixels wide
- **THEN** the 404 page shows the same rail, with no section marked as current

#### Scenario: No rail on the sign-in pages
- **WHEN** `/sign-in` is shown 1280 CSS pixels wide
- **THEN** the page has no rail, no section navigation and no Account button

#### Scenario: No navigation bar on a phone
- **WHEN** `/` is shown 375 CSS pixels wide
- **THEN** the page has no section navigation, the "Posts" heading is at the top, and the only controls beside it are the New post button and the Account button, at the end of its row

### Requirement: The theme choice is kept in a cookie
Picking Light or Dark SHALL set the cookie `theme` to `light` or `dark`, for the whole studio (`Path=/`), for one year, with `SameSite=Lax`. Picking System SHALL delete the cookie. The cookie SHALL be marked `Secure` when the studio is served over HTTPS.

#### Scenario: Light is remembered
- **WHEN** the owner picks Light and reloads the page
- **THEN** the cookie `theme` is `light` with path `/` and expires in one year, and the reloaded page is light with Light checked in the Account menu

#### Scenario: System deletes the cookie
- **WHEN** the owner had picked Dark and then picks System
- **THEN** the studio has no `theme` cookie, and the page follows the system setting

### Requirement: The first response renders the chosen theme
The studio SHALL render every page in the theme its `theme` cookie names, with native controls and scrollbars in the same scheme. The list, 404 and sign-in pages SHALL carry it in their HTML, so the first paint has the right colours whether or not scripts run; the error page, which its script draws, SHALL show it once drawn. A missing cookie, or any value other than `light` or `dark`, SHALL count as System.

#### Scenario: Dark from the first byte
- **WHEN** a browser with JavaScript turned off and a light system setting loads `/` with the cookie `theme=dark`
- **THEN** the page has the dark colours and its `color-scheme` is `dark`

#### Scenario: Light against a dark system
- **WHEN** a browser with a dark system setting loads `/` with the cookie `theme=light`
- **THEN** the page, its menus and its dialogs have the light colours and its `color-scheme` is `light`

#### Scenario: 404 page in the chosen theme
- **WHEN** a browser with a light system setting loads an address the studio doesn't have, with the cookie `theme=dark`
- **THEN** the 404 page has the dark colours

#### Scenario: Sign-in page in the chosen theme
- **WHEN** a browser with a light system setting and no session loads `/sign-in` with the cookie `theme=dark`
- **THEN** the sign-in page has the dark colours

#### Scenario: Error page in the chosen theme
- **WHEN** a browser with a light system setting loads `/` with the cookie `theme=dark` while the API can't be reached
- **THEN** the error page has the dark colours

#### Scenario: Unknown cookie value
- **WHEN** a browser with a dark system setting loads `/` with the cookie `theme=blue`
- **THEN** the page has the dark colours, System is checked in the Account menu, and `color-scheme` is `light dark`

### Requirement: New post button
The list SHALL offer a "New post" link to `/posts/new`. From 1024 CSS pixels it SHALL be the page's primary button at the right of the heading row, labelled "New post", on the orange accent with a label contrast of at least 4.5:1. Narrower, it SHALL be a 44 by 44 CSS pixel orange button with a "+" icon, named "New post", in the heading row before the Account button.

#### Scenario: Laptop
- **WHEN** `/` is shown 1280 CSS pixels wide, in light and in dark
- **THEN** a link labelled "New post" is at the right end of the "Posts" heading row, its text has a contrast of at least 4.5:1 with its background, and following it opens `/posts/new`

#### Scenario: Phone
- **WHEN** `/` is shown 375 CSS pixels wide
- **THEN** a link named "New post" with a "+" icon, at least 44 by 44 CSS pixels, is in the heading row before the Account button, and the page doesn't scroll sideways

#### Scenario: Empty list
- **WHEN** the API lists no posts
- **THEN** the New post button is still shown

### Requirement: Not-found and error pages
With a session cookie, an address the studio doesn't have, or a post the API doesn't have, SHALL get status 404 with a page that links to the list. An API failure, an API answer the studio can't use, or a missing API address SHALL get status 500 with an error page that links to the list. Neither page SHALL show anything from the API's error or a stack trace.

#### Scenario: Address the studio doesn't have
- **WHEN** the owner opens `/drafts`
- **THEN** the studio responds 404 with the 404 page, which links to `/`

#### Scenario: Error details stay hidden
- **WHEN** the API answers 500 with a problem `detail`
- **THEN** the studio's 500 response contains neither that detail nor a stack trace

#### Scenario: Unknown address without a session
- **WHEN** a browser without the session cookie opens `/drafts`
- **THEN** it is redirected to `/sign-in` before any 404

### Requirement: Row action feedback
Every row action's result SHALL show as a toast, as "Toasts stay out of the way" says. A success (`Published "Plans".`) SHALL go after five seconds. A failure other than an ended session (see studio-sign-in) naming the post and the action (`Couldn't delete "Hello". Try again.`, or `Couldn't delete the post from 27 December 2026. Try again.`) SHALL stay until dismissed or replaced by a later result for the same post. It SHALL NOT show anything from the API's error.

#### Scenario: Success stays visible
- **WHEN** the owner, on the Drafts list, publishes "Plans"
- **THEN** "Plans" leaves the list, a toast reads `Published "Plans".` and is announced politely, and it is gone after five seconds

#### Scenario: Failure stays until dismissed
- **WHEN** deleting "Hello" fails
- **THEN** a toast reading `Couldn't delete "Hello". Try again.` is announced urgently, is still shown after ten seconds, focus stays where the action left it, and its Dismiss button removes it

#### Scenario: A later result replaces the failure
- **WHEN** publishing "Plans" fails and the owner then publishes "Plans" again successfully
- **THEN** only `Published "Plans".` is shown, and no toast still names the failure

#### Scenario: A replaced result shows as the newest
- **WHEN** failures for "Plans", "Hello" and "Notes" and then "Ideas" are shown, so the "Plans" failure is hidden, and the owner then publishes "Plans" successfully
- **THEN** `Published "Plans".` is visible as the newest toast, at the bottom, and no toast names the "Plans" failure

#### Scenario: Error details stay hidden
- **WHEN** a delete fails and the API's problem has a `detail`
- **THEN** the toast names the post and the action and doesn't contain that `detail`

#### Scenario: Untitled post fails
- **WHEN** unpublishing the untitled post from 27 December 2026 fails
- **THEN** the toast reads `Couldn't unpublish the post from 27 December 2026. Try again.`

#### Scenario: Session ended
- **WHEN** publishing "Plans" from the list gets 401
- **THEN** "Plans" comes back, and the toast reads "You're signed out. Sign in, then try again.", not `Couldn't publish "Plans". Try again.`

## REMOVED Requirements

### Requirement: Theme menu
**Reason**: The menu also holds Sign out now, so it becomes the Account menu.
**Migration**: See "Account menu": the same theme choices and behaviour, under a button named "Account".

## ADDED Requirements

### Requirement: Account menu
The Account menu's button SHALL have a person icon and be named "Account", and SHALL open a menu with a "Theme" group of System, Light and Dark, the current one checked, then a separator and "Sign out". Picking a theme SHALL apply it at once, with no reload and no request to the server. Closing the menu without picking SHALL change nothing.

#### Scenario: Default choice
- **WHEN** the owner, with no theme chosen before, opens the Account menu on `/` at 1280 CSS pixels wide
- **THEN** the menu lists System, Light and Dark under "Theme", in that order, with System checked, then "Sign out"

#### Scenario: Picking Dark
- **WHEN** the system setting is light and the owner picks Dark
- **THEN** the page turns dark without a reload or a request to the studio, the menu closes, and reopening it shows Dark checked

#### Scenario: Closing without picking
- **WHEN** the owner opens the Account menu and presses Escape
- **THEN** the menu closes, focus returns to its button, and the theme and the cookie are unchanged

#### Scenario: On a phone
- **WHEN** the owner opens the Account menu at 375 CSS pixels wide
- **THEN** each item is at least 44 CSS pixels tall, and the Account button is at least 44 by 44 CSS pixels

### Requirement: Where the Account menu is
From 1024 CSS pixels every studio page except the sign-in pages SHALL show the Account button at the rail's foot. Narrower, every page with a page heading (the list, 404 and error pages) SHALL show it beside the heading; the phone editor SHALL have none, and the owner reaches it through Posts.

#### Scenario: Laptop editor
- **WHEN** `/posts/{id}` is shown 1280 CSS pixels wide
- **THEN** the Account button is at the rail's foot

#### Scenario: Phone editor
- **WHEN** `/posts/{id}` is shown 375 CSS pixels wide
- **THEN** the editor's header has no Account button

### Requirement: The Wi-Fi address is the one address
When the studio runs with `STUDIO_HOST` set, a page navigation (`Sec-Fetch-Mode: navigate`) whose `Host` is `127.0.0.1` or `localhost` SHALL be redirected to the same path and query at `https://<STUDIO_HOST>:<port>`, so the owner's cookie lives at one origin. Other requests to the loopback names, such as Next's own fetches, SHALL be answered as usual.

#### Scenario: Opened at localhost
- **WHEN** the Wi-Fi command runs with `STUDIO_HOST=MacBook-Pro.local` and the owner opens `https://localhost:3002/posts/x`
- **THEN** the browser lands on `https://macbook-pro.local:3002/posts/x`

#### Scenario: Already at the Wi-Fi address
- **WHEN** a navigation's `Host` already equals `STUDIO_HOST`, also when `STUDIO_HOST` is `localhost`
- **THEN** it is not redirected

#### Scenario: Not a navigation
- **WHEN** a request to `localhost:3002` carries `Sec-Fetch-Mode: cors` or no `Sec-Fetch-Mode`
- **THEN** it is not redirected
