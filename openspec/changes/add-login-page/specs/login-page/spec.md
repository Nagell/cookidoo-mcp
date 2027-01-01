## ADDED Requirements

### Requirement: Login form
The page at `/login/` SHALL ask for the Cookidoo email, password and country, and SHALL follow `docs/login-contract.md` for everything it sends and receives.

#### Scenario: Page opens
- **WHEN** the server answers the first request
- **THEN** heading, intro and button match `purpose`, the countries are offered in the given order, and the page says where the user returns to

#### Scenario: Country preselected
- **WHEN** `site` is `null`
- **THEN** the country that fits the browser language is selected, otherwise the first one

#### Scenario: Successful login
- **WHEN** the server answers with an allowed `redirect`
- **THEN** the browser goes there and the login page is not left in the history

#### Scenario: Unexpected redirect
- **WHEN** `redirect` starts with anything the contract does not list, such as `javascript:` or `http://localhost.example.com`
- **THEN** the page does not go there and shows the general message

#### Scenario: Submitted twice
- **WHEN** the user presses the button or Enter again while waiting
- **THEN** nothing is sent a second time

### Requirement: Clear messages
The page SHALL show a message for every error in the contract, in the chosen language, without losing what the user typed except the password after `invalid_credentials`.

#### Scenario: Wrong password
- **WHEN** the server answers `invalid_credentials`
- **THEN** the message appears, the email stays, the password is empty and has the cursor

#### Scenario: No way to continue
- **WHEN** the server answers `request_expired` or `nothing_stored`, or the first request fails for any reason
- **THEN** the form is replaced by a message

#### Scenario: Slow login
- **WHEN** the answer takes longer than 8 seconds
- **THEN** the page asks the user to keep it open, and it waits up to 70 seconds

### Requirement: Honest notice
The page SHALL show the short notice from `texts.md` directly above the button, and the details in an accordion that is closed at first.

#### Scenario: Before logging in
- **WHEN** the page is ready
- **THEN** the full short notice can be read without opening anything

#### Scenario: Details opened
- **WHEN** the user opens the details
- **THEN** they show what is stored, where, how long, how to delete it, the liability text and the operator from the server

### Requirement: Password stays private
The page SHALL send the password only to `/login/session` and SHALL NOT store, log or display it, except in the field when the user asks to see it.

#### Scenario: Script fails
- **WHEN** JavaScript is off or `login.js` does not load
- **THEN** the password cannot end up in the address, and without JavaScript the page says that it needs it

#### Scenario: Nothing from outside
- **WHEN** the page is used
- **THEN** it loads and contacts nothing except this server, and it works under the Content-Security-Policy from the design

### Requirement: Usable for everyone
The page SHALL work from 320 px width, in light and dark mode, with the keyboard only, with a screen reader and with password managers.

#### Scenario: Password manager
- **WHEN** a password manager is used
- **THEN** it can fill email and password (`autocomplete="username"` and `"current-password"`, real labels, one real form)

#### Scenario: Message appears
- **WHEN** a message is shown
- **THEN** a screen reader reads it out, and colour is not the only sign of an error

#### Scenario: Contrast
- **WHEN** any state is shown in light or dark mode
- **THEN** text has a contrast of at least 4.5 to 1, and the focused element is clearly visible

### Requirement: Own look
The page SHALL NOT use logos, colours or layouts that make it look like a page of Cookidoo or Vorwerk.

#### Scenario: First impression
- **WHEN** someone opens the page
- **THEN** it says that it is unofficial, and nothing suggests that Vorwerk runs it

### Requirement: Shared look
The login and settings pages SHALL share one look: a dark side panel next to the centred content, the colours from the design, icons and short animations.

#### Scenario: Wide screen
- **WHEN** the window is at least 60rem wide
- **THEN** the side panel stands on the left and the content is centred in the rest

#### Scenario: Phone
- **WHEN** the window is narrower
- **THEN** the panel becomes a slim bar at the top, and nothing overlaps or scrolls sideways

#### Scenario: Less movement
- **WHEN** the user has asked their system for reduced motion
- **THEN** nothing moves except a waiting indicator
