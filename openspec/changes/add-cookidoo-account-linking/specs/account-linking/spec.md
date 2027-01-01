## ADDED Requirements

### Requirement: Link a Cookidoo account in the browser
The server SHALL let anyone link their Cookidoo account on its own page, without any other sign-in. Tools SHALL NOT accept Cookidoo credentials. Each link SHALL create a connection for the AI client that started it.

#### Scenario: Successful link
- **WHEN** a user submits a correct Cookidoo email and password
- **THEN** the server logs in to Cookidoo once, stores the encrypted tokens and continues to the AI client

#### Scenario: Returning user
- **WHEN** a user whose Cookidoo account id is already known logs in again
- **THEN** the server loads their saved settings, updates their email and keeps their other connections

#### Scenario: Wrong credentials
- **WHEN** Cookidoo rejects the login
- **THEN** the page shows an error, keeps the email but not the password, and stores nothing except the attempt

#### Scenario: No valid request
- **WHEN** a login form is submitted, or the link page opened, without a valid sealed request and the matching cookie
- **THEN** the server refuses it and sends nothing to Cookidoo

#### Scenario: Too many attempts
- **WHEN** a user submits the form more than 5 times for one email, or 10 times from one IP address within 15 minutes, or all users together more than 100 times within an hour, on any instance
- **THEN** the server refuses further attempts without contacting Cookidoo

#### Scenario: Target of the sign-in
- **WHEN** the link page is shown
- **THEN** it names the place the sign-in returns to, taken from the redirect address

### Requirement: No stored password
The server SHALL use the Cookidoo password only for the login in the same request and SHALL NOT store or log it.

#### Scenario: After linking
- **WHEN** an account was linked
- **THEN** neither the database nor the logs contain the password

### Requirement: Tokens unreadable from storage
Cookidoo tokens SHALL be encrypted with a random key per connection. The key SHALL NOT be stored or logged by the server and SHALL only leave it encrypted, inside authorization codes, connector tokens, tickets and the account page's session cookie.

#### Scenario: Database and server secrets
- **WHEN** someone has the whole database and all environment variables, but no connector token
- **THEN** they cannot decrypt any Cookidoo token

#### Scenario: Row copied to another connection
- **WHEN** encrypted tokens are read from the row of a different connection
- **THEN** the server refuses them

### Requirement: Clear notice
The link page SHALL say, visible without opening anything, that it is unofficial, that the password is used once and not stored, that an encrypted key with access to the Cookidoo account is stored, and that the AI can create, change and delete the user's own recipes. An accordion SHALL explain what is stored, where, for how long, how it is encrypted, what the operator can and cannot see, how to delete it, who the operator is, and the disclaimer, in German and English.

#### Scenario: Page opened
- **WHEN** the link page is shown
- **THEN** the short notice is visible and the accordion is closed

### Requirement: Account page
`/account` SHALL require a ticket from the chat or a Cookidoo login, and show the linked Cookidoo email, the Cookidoo site and the user's connections.

#### Scenario: Change the site
- **WHEN** the user saves another Cookidoo site
- **THEN** the next tool call of every connection uses its address, locale and label language

#### Scenario: Opened from the chat
- **WHEN** the page is opened with a valid ticket
- **THEN** no login is needed, and the user can also log in to the same Cookidoo account again for that connection, so that the AI client keeps working without reconnecting

#### Scenario: Opened directly
- **WHEN** the page is opened without a ticket and the user logs in with Cookidoo
- **THEN** the page shows their settings, and the tokens of that login are revoked and not stored

#### Scenario: Opened directly by an unknown account
- **WHEN** the account that logged in has no record
- **THEN** the page says that nothing is stored and creates nothing

#### Scenario: Used or expired ticket
- **WHEN** the ticket was used before or is older than 15 minutes
- **THEN** it is refused and the page asks for the Cookidoo login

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
- **THEN** the user and all connections are deleted, the token of the ticket's connection is revoked at Cookidoo, and the AI clients must sign in again

### Requirement: Daily cleanup
A daily job SHALL delete login attempts older than an hour, expired tickets, connections whose Cookidoo login ended more than 30 days ago, and users without any connection. It SHALL only run with the correct `CRON_SECRET`.

#### Scenario: Quiet server
- **WHEN** nobody uses the server for weeks
- **THEN** expired data is still deleted

#### Scenario: Called by a stranger
- **WHEN** the job's address is called without the secret
- **THEN** the server answers 401 and deletes nothing

### Requirement: Database changes before going live
The production deployment SHALL apply missing database changes before the new version serves requests.

#### Scenario: Failing change
- **WHEN** a database change fails during the deployment
- **THEN** it is rolled back, the deployment fails and the previous version stays online

#### Scenario: Nothing to change
- **WHEN** all changes were applied before
- **THEN** the deployment continues without touching the tables

### Requirement: Sleeping database
The server SHALL wait for a paused database and retry for up to 15 seconds per request. It SHALL NOT treat an unavailable database as a missing connection.

#### Scenario: Database wakes up
- **WHEN** the first query fails or times out because the database is starting
- **THEN** the server tries again and the user sees only a short delay

#### Scenario: Database unavailable
- **WHEN** the database does not answer in time or its plan limit is reached
- **THEN** the page or tool says that the service is temporarily unavailable, `/mcp` and `/token` answer 503, and no Cookidoo token is refreshed

#### Scenario: Client after an outage
- **WHEN** the database is available again
- **THEN** the AI client continues with its existing connection, without a new sign-in
