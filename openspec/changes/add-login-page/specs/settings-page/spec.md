## ADDED Requirements

### Requirement: Settings page
The page at `/account/` SHALL show the Cookidoo email, the country and the connected AI apps, and SHALL follow `docs/account-contract.md` for everything it sends and receives.

#### Scenario: Opened from the chat
- **WHEN** the address contains a ticket
- **THEN** the page removes it from the address bar before sending it, and shows the settings

#### Scenario: Not logged in
- **WHEN** the server answers `login_required` while the page opens
- **THEN** the browser goes to `/account/login`, and the back button does not lead into a loop

#### Scenario: No connected app
- **WHEN** `connections` is empty
- **THEN** the page says so, and country, deletion and logging out still work

#### Scenario: Ended Cookidoo login
- **WHEN** a connection is `expired`
- **THEN** the page marks it, offers to log in again if it is the current one, and otherwise says to open the settings from that app

### Requirement: Change the country
The page SHALL save a new country as soon as it is chosen and show whether that worked.

#### Scenario: Saved
- **WHEN** the server accepts the country
- **THEN** the page confirms it briefly, and a screen reader reads it out

#### Scenario: Not saved
- **WHEN** saving fails
- **THEN** the previous country is shown again with a message

### Requirement: Disconnect and delete
The page SHALL ask for confirmation before it disconnects an app or deletes everything, and SHALL say what will be removed.

#### Scenario: Cancelled
- **WHEN** the user cancels or presses Escape
- **THEN** nothing is sent and the focus returns to the button

#### Scenario: Disconnected
- **WHEN** the server confirms
- **THEN** only this app disappears from the list, and the page says so if its key could not be cancelled at Cookidoo

#### Scenario: Everything deleted
- **WHEN** the server confirms the deletion
- **THEN** the page replaces the settings with a message and no longer shows any personal data

#### Scenario: Confirmed twice
- **WHEN** the user confirms again while waiting
- **THEN** nothing is sent a second time

### Requirement: Log out
The page SHALL offer to log out at any time without scrolling to the end of the page, and SHALL make clear that this does not disconnect any app.

#### Scenario: Logged out
- **WHEN** the user logs out
- **THEN** the page removes all personal data, says that the AI apps stay connected and offers to log in

#### Scenario: Logging out fails
- **WHEN** the server does not confirm
- **THEN** the page shows a message and does not claim that the user is logged out

#### Scenario: Back button
- **WHEN** the browser restores the page after logging out
- **THEN** it asks the server again instead of showing the old data

#### Scenario: Visit ended
- **WHEN** the server answers `login_required` to a change
- **THEN** the page removes all personal data and offers to log in again

### Requirement: Same standards as the login page
The settings page SHALL meet the requirements "Usable for everyone", "Own look" and "Shared look" of the login page, load nothing from outside and never store or log the ticket.

#### Scenario: App with a strange name
- **WHEN** the name of a connected app contains HTML
- **THEN** it appears as plain text
