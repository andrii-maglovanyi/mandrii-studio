# Spec Delta

## MODIFIED Requirements

### Requirement: The list is always current
Every load of the list SHALL request the API anew, and so SHALL every successful row action and every successful save or publication change in the editor, for both the list and the counts. So SHALL a save or publication change in the editor that finds the post gone, while the editor stays open. The studio SHALL NOT serve an earlier answer, and going Back after a row action or a save SHALL NOT show the list from before it.

#### Scenario: Two loads
- **WHEN** the owner loads `/` twice
- **THEN** the API receives two list requests and two count requests

#### Scenario: Back after a delete
- **WHEN** the owner deletes "Hello", follows a tag, then goes Back
- **THEN** the list doesn't show "Hello"

#### Scenario: Back after a save
- **WHEN** the owner follows "Plans" from the list, changes its title to "Plans for 2027", saves, then goes Back
- **THEN** the list shows "Plans for 2027" and not "Plans"

#### Scenario: Back after publishing in the editor
- **WHEN** the owner follows the draft "Plans" from the Drafts list, publishes it in the editor, then goes Back
- **THEN** the Drafts list doesn't show "Plans", and its count is one lower

#### Scenario: Back after the post is gone
- **WHEN** the owner follows "Plans" from the list, "Plans" is deleted elsewhere, and the owner saves a change or publishes it, then goes Back
- **THEN** the editor stays open with "This post no longer exists." until the owner goes Back, and the list doesn't show "Plans"

#### Scenario: API unreachable
- **WHEN** the API can't be reached or doesn't answer within 8 seconds
- **THEN** `/` responds 500 with the error page
