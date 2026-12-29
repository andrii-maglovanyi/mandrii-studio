# Spec Delta

## ADDED Requirements

### Requirement: Theme menu
Every studio page SHALL offer a Theme menu with the choices System, Light and Dark, System being the default. Its button SHALL show the current choice as an icon and be named "Theme: <choice>". The menu SHALL mark the current choice as checked. Picking a choice SHALL apply it to the page at once, with no reload and no request to the server, and every Theme button on the page SHALL then show it. Closing the menu without picking SHALL change nothing.

#### Scenario: Default choice
- **WHEN** the owner, with no theme chosen before, opens the Theme menu on `/` at 1280 CSS pixels wide
- **THEN** the button was named "Theme: System", and the menu lists System, Light and Dark in that order, with System checked

#### Scenario: Picking Dark
- **WHEN** the system setting is light and the owner picks Dark
- **THEN** the page turns dark without a reload or a request to the studio, the menu closes, and the button is named "Theme: Dark" and shows a moon

#### Scenario: Closing without picking
- **WHEN** the owner opens the Theme menu and presses Escape
- **THEN** the menu closes, focus returns to its button, and the theme and the cookie are unchanged

#### Scenario: On a phone
- **WHEN** the owner opens the Theme menu at 375 CSS pixels wide
- **THEN** each choice is at least 44 CSS pixels tall, and the Theme button is at least 44 by 44 CSS pixels

### Requirement: The theme choice is kept in a cookie
Picking Light or Dark SHALL set the cookie `theme` to `light` or `dark`, for the whole studio (`Path=/`), for one year, with `SameSite=Lax`. Picking System SHALL delete the cookie. The cookie SHALL be marked `Secure` when the studio is served over HTTPS.

#### Scenario: Light is remembered
- **WHEN** the owner picks Light and reloads the page
- **THEN** the cookie `theme` is `light` with path `/` and expires in one year, and the reloaded page is light with "Theme: Light" on its button

#### Scenario: System deletes the cookie
- **WHEN** the owner had picked Dark and then picks System
- **THEN** the studio has no `theme` cookie, and the page follows the system setting

### Requirement: The first response renders the chosen theme
The studio SHALL render every page in the theme its `theme` cookie names, with native controls and scrollbars in the same scheme. The list and 404 pages SHALL carry it in their HTML, so the first paint has the right colours whether or not scripts run; the error page, which its script draws, SHALL show it once drawn. A missing cookie, or any value other than `light` or `dark`, SHALL count as System.

#### Scenario: Dark from the first byte
- **WHEN** a browser with JavaScript turned off and a light system setting loads `/` with the cookie `theme=dark`
- **THEN** the page has the dark colours and its `color-scheme` is `dark`

#### Scenario: Light against a dark system
- **WHEN** a browser with a dark system setting loads `/` with the cookie `theme=light`
- **THEN** the page, its menus and its dialogs have the light colours and its `color-scheme` is `light`

#### Scenario: 404 page in the chosen theme
- **WHEN** a browser with a light system setting loads an address the studio doesn't have, with the cookie `theme=dark`
- **THEN** the 404 page has the dark colours

#### Scenario: Error page in the chosen theme
- **WHEN** a browser with a light system setting loads `/` with the cookie `theme=dark` while the API can't be reached
- **THEN** the error page has the dark colours

#### Scenario: Unknown cookie value
- **WHEN** a browser with a dark system setting loads `/` with the cookie `theme=blue`
- **THEN** the page has the dark colours, the Theme button is named "Theme: System", and `color-scheme` is `light dark`

### Requirement: System follows the system setting while the page is open
While System is chosen, a change to the system's light or dark setting SHALL switch an open page at once, without a reload. While Light or Dark is chosen, the system setting SHALL have no effect.

#### Scenario: System setting changes
- **WHEN** System is chosen and the system setting changes from light to dark while `/` is open
- **THEN** the page turns dark without a reload

#### Scenario: A chosen theme ignores the system
- **WHEN** Light is chosen and the system setting changes from light to dark while `/` is open
- **THEN** the page stays light

## MODIFIED Requirements

### Requirement: Studio navigation
At 1024 CSS pixels and wider, every studio page SHALL show the studio's sections as links in a vertical rail at the left edge, each with an icon and a label, the current one marked; the studio's mark at its top SHALL NOT be a link, and the Theme menu's button, labelled "Theme", SHALL be at its foot, outside the section navigation. In this change the only section is Posts, at `/`, so narrower screens SHALL show no section navigation; a bottom navigation bar comes with the second section.

#### Scenario: Rail on a laptop
- **WHEN** `/` is shown 1280 CSS pixels wide
- **THEN** a navigation landmark at the left holds a "Posts" link to `/` with an icon, marked with `aria-current="page"`, and no other link, and the "Theme: System" button is at the bottom of the rail

#### Scenario: Navigation on the 404 page
- **WHEN** the owner opens an address the studio doesn't have, 1280 CSS pixels wide
- **THEN** the 404 page shows the same rail, with no section marked as current

#### Scenario: No navigation bar on a phone
- **WHEN** `/` is shown 375 CSS pixels wide
- **THEN** the page has no section navigation, the "Posts" heading is at the top, and the only control beside it is the Theme button, at the end of its row
