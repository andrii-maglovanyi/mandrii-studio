# Spec Delta

## MODIFIED Requirements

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
