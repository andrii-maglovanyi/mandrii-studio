# Spec Delta

## MODIFIED Requirements

### Requirement: Table on a laptop, stacked rows on a phone
From 1024 CSS pixels wide, when the table fits the list's width ("The Title column keeps its width"), the list SHALL be a table with the columns Title (with the tags under it), Status, Updated, Created and Published, and a menu button per row. Otherwise, each post SHALL be a compact row with its title (cut after two lines) or untitled date, its status in words with a coloured dot, the sorted date with its label (Updated when sorted by title), and the menu button.

#### Scenario: Laptop width
- **WHEN** the list is shown 1024 or 1280 CSS pixels wide at default text size
- **THEN** it is a table whose header cells are Title, Status, Updated, Created and Published, with one row per post, and the page doesn't scroll sideways

#### Scenario: Title keeps its width
- **WHEN** the table is shown 1024 CSS pixels wide at default text size
- **THEN** the Title column is at least 256 CSS pixels wide

#### Scenario: Larger text gets the compact rows
- **WHEN** the list is shown 1024 CSS pixels wide with text at 200%
- **THEN** the page has no table, each post is a compact row whose title is visible, and the sort button is shown

#### Scenario: Phone row
- **WHEN** the list sorted by creation date is shown 375 CSS pixels wide
- **THEN** a draft created two days ago reads `Draft · Created 2 days ago`, with no tags and no slug, and the page has no table

#### Scenario: Phone row sorted by title
- **WHEN** the list sorted by title is shown 375 CSS pixels wide
- **THEN** a published post updated three hours ago reads `Published · Updated 3 hours ago`

### Requirement: Row menu
Each post SHALL have a menu button named after the post ("Actions for Hello", or for an untitled post "Actions for the post from 27 December 2026"). It SHALL offer View on site (published posts only), Publish or Unpublish, and Delete, and work with keyboard and pointer. In the table it opens beside the button; in the compact rows, as a bottom sheet that first shows the post's title (and slug when untitled), status, exact dates and tag links.

#### Scenario: Menu of a draft
- **WHEN** the owner opens the menu of a draft
- **THEN** it offers Publish and Delete, and no View on site or Unpublish

#### Scenario: Menu of a published post
- **WHEN** the owner opens the menu of a published post with the keyboard
- **THEN** it offers View on site, Unpublish and Delete, and Escape closes it with focus back on the button

#### Scenario: Menu on a phone
- **WHEN** the owner, 375 CSS pixels wide, opens the menu of "Hello" tagged "Go"
- **THEN** a sheet from the bottom shows "Hello", its status, its exact dates, a "Go" tag link and the actions, and following "Go" shows the list filtered by `tag=go`

#### Scenario: Compact rows on a laptop
- **WHEN** the owner, 1024 CSS pixels wide with text at 200%, opens a post's menu
- **THEN** it opens as the bottom sheet

### Requirement: Publish and unpublish from the list
Choosing Publish or Unpublish SHALL first ask, as "Publish and unpublish ask first" says. Confirming SHALL change the row's status at once and call the API's publication route for that post. When the API confirms, the list and the counts SHALL be read again and the change shown and announced as in "Row action feedback". A 404 SHALL count as done for Unpublish. For Publish, a 404 SHALL read the list and counts again and say the post no longer exists.

#### Scenario: Publish a draft
- **WHEN** the owner chooses Publish for the draft "Plans" and confirms
- **THEN** the row shows "Published" before the API answers, the API receives `PUT /studio/posts/{id}/publication`, then the list and counts are requested again and `Published "Plans".` is shown and announced

#### Scenario: Publish fails
- **WHEN** the owner confirms publishing "Plans" and the API answers 500
- **THEN** the row shows "Draft" again and an error naming "Plans" is shown

#### Scenario: Publish a deleted post
- **WHEN** the owner confirms publishing "Plans" and the API answers 404
- **THEN** the list and counts are requested again, "Plans" is gone from the list, and `"Plans" no longer exists.` is shown

### Requirement: Row action feedback
Every row action's result SHALL show as a toast, as "Toasts stay out of the way" says. A success (`Published "Plans".`) SHALL go after five seconds. A failure naming the post and the action (`Couldn't delete "Hello". Try again.`, or `Couldn't delete the post from 27 December 2026. Try again.`) SHALL stay until dismissed or replaced by a later result for the same post. It SHALL NOT show anything from the API's error.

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

## ADDED Requirements

### Requirement: Toasts stay out of the way
Toasts SHALL show at the bottom right from 1024 CSS pixels and along the bottom edge narrower, above the safe area, newest at the bottom and at most three visible. They SHALL be announced, a failure urgently, and never take focus. A countdown SHALL pause while the toasts are hovered or focused and resume with the time it had left. Showing or removing a toast SHALL NOT move anything on the page.

#### Scenario: Where toasts show
- **WHEN** a toast shows 1280 CSS pixels wide, and again 375 CSS pixels wide
- **THEN** at 1280 its right and bottom edges are 24 CSS pixels from the window's, and at 375 it spans the width less 16 CSS pixels on each side, and its bottom is 16 CSS pixels plus the bottom safe-area inset above the window's bottom

#### Scenario: Phone with a home indicator
- **WHEN** a toast shows 375 CSS pixels wide on a screen whose bottom safe-area inset is 34 CSS pixels
- **THEN** its bottom edge is 50 CSS pixels above the window's bottom, and its Dismiss button is at least 44 by 44 CSS pixels

#### Scenario: The list doesn't move
- **WHEN** a toast appears and when it goes
- **THEN** the table's header stays at the same place on the page

#### Scenario: Paused while hovered
- **WHEN** the owner puts the pointer on a success toast as it appears, keeps it there for eight seconds and moves it away
- **THEN** the toast is still shown at the end of the eight seconds, is still shown 4.9 seconds after the pointer left, and is gone 5 seconds after

#### Scenario: Paused while focused
- **WHEN** the owner moves focus into the toasts (F6) as a success toast appears, keeps it there for eight seconds and moves it out
- **THEN** the toast is still shown at the end of the eight seconds, is still shown 4.9 seconds after focus left, and is gone 5 seconds after

#### Scenario: A fourth toast
- **WHEN** four failures are shown, one after another
- **THEN** the three newest are visible, the oldest is hidden and inert, and dismissing one of the three shows it again

### Requirement: The Title column keeps its width
The table's Title column SHALL be at least 16 rem wide (256 CSS pixels at default text). When the list's content column can't fit the table with that Title column at the current text size, the list SHALL show the compact rows instead.

#### Scenario: Narrowest table
- **WHEN** with text at 125% and a window over 1024 CSS pixels, the list's content column is 1 CSS pixel narrower than the table needs (47.5 rem, 950 CSS pixels at that size), and then exactly as wide
- **THEN** first the list shows the compact rows, and then the table with a Title column of at least 16 rem (320 CSS pixels at that size)

### Requirement: Publish and unpublish ask first
Choosing Publish SHALL open a dialog titled with the post's name (`Publish "Plans"?`) that says "It will appear on the public site.". Unpublish SHALL open `Unpublish "Hello"?` saying "It will leave the public site. You can publish it again later.". The confirm button SHALL be labelled Publish or Unpublish, and Cancel SHALL be focused, as for Delete. Until confirmed, nothing changes. Cancel or Escape SHALL close the dialog with focus back on the row's menu button.

#### Scenario: Publish asks
- **WHEN** the owner chooses Publish for the draft "Plans"
- **THEN** a dialog titled `Publish "Plans"?` says "It will appear on the public site.", its buttons are "Cancel", focused, and "Publish", the row still shows "Draft", and the API has received no publication request

#### Scenario: Unpublish asks
- **WHEN** the owner chooses Unpublish for "Hello"
- **THEN** a dialog titled `Unpublish "Hello"?` says "It will leave the public site. You can publish it again later.", Cancel is focused, and the other button is "Unpublish"

#### Scenario: Untitled post
- **WHEN** the owner chooses Publish for the untitled post from 27 December 2026
- **THEN** the dialog is titled `Publish the post from 27 December 2026?`

#### Scenario: Cancel
- **WHEN** the owner chooses Unpublish for "Hello" and presses Cancel or Escape
- **THEN** the dialog closes, focus is on the "Hello" row's menu button, the row still shows "Published", and the API has received no publication request

### Requirement: Table header and hovered rows
The table's header cells SHALL have no fill: muted labels, the sorted one in the text colour, over one hairline. Table rows SHALL have no dividers. The row under the pointer SHALL take the muted fill with rounded ends, and a hovered first row SHALL NOT touch the header's hairline.

#### Scenario: Header without a band
- **WHEN** the table is shown, in light and in dark
- **THEN** its header cells have a transparent background, the unsorted labels are in the muted text colour, and the header has a one-pixel bottom border in the hairline colour

#### Scenario: Hovered row
- **WHEN** the pointer is over a row
- **THEN** that row's cells have the muted background, its first and last cells have rounded outer corners, and other rows have no background

#### Scenario: First row hovered
- **WHEN** the pointer is over the first row
- **THEN** a gap of at least 4 CSS pixels separates the header's hairline from that row's fill

### Requirement: The list at larger text
With text at 200%, the list page SHALL NOT scroll sideways at 375 or 1024 CSS pixels wide, every post's title (or untitled date) SHALL stay visible, and every status tab SHALL be reachable. The status tabs SHALL scroll within their own row when they don't fit, and the toolbar SHALL wrap instead of shrinking the search field.

#### Scenario: Phone at 200% text
- **WHEN** the list is shown 375 CSS pixels wide with text at 200%
- **THEN** the page is no wider than the screen, the status tab row scrolls sideways to show Published, and the search field is at least as wide as its placeholder text

#### Scenario: Laptop at 200% text
- **WHEN** the list is shown 1024 CSS pixels wide with text at 200%
- **THEN** the page is no wider than the screen and every post's title is visible

### Requirement: Touch targets on large touch screens
From 1024 CSS pixels, on a coarse pointer (a touch screen), the status panel links, the search field, the Remove tag control, the sort header links and the row menu buttons SHALL each have an interactive area at least 44 CSS pixels tall, and the icon-only ones at least 44 by 44. With a fine pointer they keep their compact sizes.

#### Scenario: Tablet in landscape
- **WHEN** the list with a tag filter is shown 1280 CSS pixels wide on a touch screen
- **THEN** the status panel links, search field, sort header links and Remove tag and row menu buttons each have an interactive area at least 44 CSS pixels tall, and the Remove tag and row menu buttons at least 44 wide

#### Scenario: Mouse keeps compact sizes
- **WHEN** the same list is shown 1280 CSS pixels wide with a mouse
- **THEN** the row menu buttons are 32 by 32 CSS pixels and the search field 38 CSS pixels tall
