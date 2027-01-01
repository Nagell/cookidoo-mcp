## ADDED Requirements

### Requirement: Link a Cookidoo account in the browser
The server SHALL let a signed-in user link a Cookidoo account on its own page. Tools SHALL NOT accept Cookidoo credentials. Each link SHALL create a connection for the AI client that started it.

#### Scenario: Successful link
- **WHEN** a signed-in user submits a correct Cookidoo email and password
- **THEN** the server logs in to Cookidoo once, stores the encrypted tokens and continues to the AI client

#### Scenario: Returning user
- **WHEN** a user whose Google email is already known signs in again
- **THEN** the page preselects their saved language and keeps their other connections

#### Scenario: Wrong credentials
- **WHEN** Cookidoo rejects the login
- **THEN** the page shows an error, keeps the email but not the password, and stores nothing except the attempt

#### Scenario: No valid sign-in
- **WHEN** the form is opened or submitted without a valid sealed request and the matching cookie
- **THEN** the server refuses it and sends nothing to Cookidoo

#### Scenario: Too many attempts
- **WHEN** a user submits the form more than 5 times within 15 minutes, or all users together more than 30 times within an hour, on any instance
- **THEN** the server refuses further attempts without contacting Cookidoo

### Requirement: No stored password
The server SHALL use the Cookidoo password only for the login in the same request and SHALL NOT store or log the password or the Cookidoo email.

#### Scenario: After linking
- **WHEN** an account was linked
- **THEN** neither the database nor the logs contain the password or the Cookidoo email

### Requirement: Tokens unreadable from storage
Cookidoo tokens SHALL be encrypted with a random key per connection. The key SHALL NOT be stored or logged by the server and SHALL only leave it inside encrypted connector tokens and tickets.

#### Scenario: Database and server secrets
- **WHEN** someone has the whole database and all environment variables, but no connector token
- **THEN** they cannot decrypt any Cookidoo token

#### Scenario: Row copied to another connection
- **WHEN** encrypted tokens are read from the row of a different connection
- **THEN** the server refuses them

### Requirement: Clear notice
The link page SHALL say, visible without opening anything, that it is unofficial, that the password is used once and not stored, that an encrypted key is stored, and that the AI can create, change and delete the user's own recipes. An accordion SHALL explain what is stored, where, for how long, how it is encrypted, what the operator can and cannot see, how to delete it, who the operator is, and the disclaimer, in German and English.

#### Scenario: Page opened
- **WHEN** the link page is shown
- **THEN** the short notice is visible and the accordion is closed

### Requirement: Account page
`/account` SHALL require Google sign-in and show the language setting and the user's connections.

#### Scenario: Change the language
- **WHEN** the user saves another language
- **THEN** the next tool call of every connection uses it

#### Scenario: Opened from the chat
- **WHEN** the page is opened with a valid ticket and the Google email matches its connection
- **THEN** the user can also log in to Cookidoo again for that connection, and the AI client keeps working without reconnecting

#### Scenario: Ticket of another user
- **WHEN** the ticket belongs to a different email or is older than 15 minutes
- **THEN** it is ignored

### Requirement: Disconnect and delete
The account page SHALL let users disconnect one connection or delete everything, and SHALL ask for confirmation first.

#### Scenario: Confirmation
- **WHEN** the user chooses to disconnect or delete
- **THEN** the page says what will be removed and does nothing until the user confirms

#### Scenario: Disconnect with a ticket
- **WHEN** the user confirms and the ticket holds the connection's key
- **THEN** the server asks Cookidoo to revoke the refresh token and deletes the connection, even if the revocation fails

#### Scenario: Disconnect without a ticket
- **WHEN** the user confirms without a ticket for the connection
- **THEN** the server deletes the connection and says that the unreadable token expires at Cookidoo by itself

#### Scenario: Delete everything
- **WHEN** the user confirms deleting everything
- **THEN** the user and all connections are deleted, login attempts disappear within an hour or at the next cleanup, and the AI clients must sign in again

#### Scenario: Expired connections
- **WHEN** an account is linked and other connections expired more than 30 days ago
- **THEN** those connections are deleted, and so are users without any connection

### Requirement: Sleeping database
The server SHALL wait for a paused database and retry for up to 15 seconds.

#### Scenario: Database wakes up
- **WHEN** the first query fails or times out because the database is starting
- **THEN** the server tries again and the user sees only a short delay

#### Scenario: Database unavailable
- **WHEN** the database does not answer in time or its plan limit is reached
- **THEN** the page or tool says that the service is temporarily unavailable, and no Cookidoo token is refreshed
