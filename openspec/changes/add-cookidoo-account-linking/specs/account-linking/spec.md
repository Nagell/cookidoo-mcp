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
- **THEN** the server answers `invalid_credentials` and stores nothing except the attempt

#### Scenario: Too many attempts
- **WHEN** a user submits the form more than 5 times for one email, or 10 times from one IP address (for IPv6, one `/64` network) within 15 minutes, or all users together more than 100 times within an hour, on any instance
- **THEN** the server refuses further attempts without contacting Cookidoo

#### Scenario: Same address written differently
- **WHEN** attempts for one email differ only in case, surrounding spaces or compatibility characters such as wide letters
- **THEN** they count as attempts for the same email

#### Scenario: Not an email
- **WHEN** the submitted email has no name, `@` or domain
- **THEN** the server answers `invalid_input`, counts no attempt and sends nothing to Cookidoo

### Requirement: Login endpoint
`/login/session` SHALL answer the login page exactly as written in `docs/login-contract.md`.

#### Scenario: Page asks what to show
- **WHEN** the page opens with a valid login cookie
- **THEN** the server answers with purpose, target, countries and operator, without using the database

#### Scenario: No valid request
- **WHEN** the cookie is missing, forged, expired, already used or belongs to another `r`
- **THEN** the server answers `request_expired` and sends nothing to Cookidoo. A copy of a used cookie is only noticed on submitting, because opening the page does not use the database

#### Scenario: Same login submitted twice
- **WHEN** one login is submitted twice at the same time and Cookidoo accepts both
- **THEN** only one leads on, and the tokens of the other are revoked

#### Scenario: Login could not be saved
- **WHEN** Cookidoo accepts the login but saving it fails
- **THEN** the login does not count as used, and the user can send the form again

#### Scenario: Unknown whether the login was saved
- **WHEN** the database stops answering while the login is saved
- **THEN** the server answers `unavailable` and does not revoke the new tokens, because they may be stored. If they were, sending the form again gets `request_expired`

#### Scenario: Request from another site
- **WHEN** a submission has a foreign or missing `Origin` or is not JSON
- **THEN** the server refuses it and sends nothing to Cookidoo

#### Scenario: Two logins at once
- **WHEN** a user has two logins open in two tabs
- **THEN** each one returns to its own target

#### Scenario: Another account on renewal
- **WHEN** a user renews a connection with a different Cookidoo account
- **THEN** the server answers `different_account`, revokes the new tokens and leaves the connection as it was

### Requirement: No stored password
The server SHALL use the Cookidoo password only for the login in the same request and SHALL NOT store or log it.

#### Scenario: After linking
- **WHEN** an account was linked
- **THEN** neither the database nor the logs contain the password

### Requirement: Tokens unreadable from storage
Cookidoo tokens SHALL be encrypted with a random key per connection. The key SHALL NOT be stored or logged by the server and SHALL only leave it encrypted, inside authorization codes, connector tokens, tickets, the account page's session cookie and the cookie of a login that renews the connection.

#### Scenario: Database and server secrets
- **WHEN** someone has the whole database and all environment variables, but no connector token
- **THEN** they cannot decrypt any Cookidoo token

#### Scenario: Row copied to another connection
- **WHEN** encrypted tokens are read from the row of a different connection
- **THEN** the server refuses them

### Requirement: Account settings
The addresses under `/account/` SHALL answer the settings page exactly as written in `docs/account-contract.md`. They SHALL require a ticket from the chat or a Cookidoo login, and give only the user's own email, Cookidoo site and connections.

#### Scenario: Change the site
- **WHEN** the user saves another Cookidoo site
- **THEN** the next tool call of every connection uses its address, locale and label language

#### Scenario: Opened from the chat
- **WHEN** the page is opened with a valid ticket
- **THEN** no login is needed, and the user can also log in to the same Cookidoo account again for that connection, so that the AI client keeps working without reconnecting

#### Scenario: Opened directly
- **WHEN** the page is opened without a ticket and the user logs in with Cookidoo
- **THEN** the server gives the page their settings, and the tokens of that login are revoked and not stored

#### Scenario: Opened directly by an unknown account
- **WHEN** the account that logged in has no record
- **THEN** the server answers `nothing_stored`, revokes the tokens of that login and creates nothing

#### Scenario: Used or expired ticket
- **WHEN** the ticket was used before or is older than 15 minutes
- **THEN** the server answers `login_required`

#### Scenario: Logged out
- **WHEN** the user logs out
- **THEN** the browser's session cookie is deleted, further requests get `login_required`, and every AI client stays connected

#### Scenario: Request from another site
- **WHEN** a change has a foreign or missing `Origin` or is not JSON
- **THEN** the server refuses it and changes nothing

### Requirement: Disconnect and delete
The server SHALL let users disconnect one of their connections or delete everything. The settings page asks for confirmation first.

#### Scenario: Someone else's connection
- **WHEN** the id belongs to another user or does not exist
- **THEN** the server answers `not_found` and changes nothing

#### Scenario: Disconnect with a ticket
- **WHEN** the user confirms and the ticket holds the connection's key
- **THEN** the server asks Cookidoo to revoke the refresh token and deletes the connection, even if the revocation fails

#### Scenario: Disconnect without a ticket
- **WHEN** the user confirms without a ticket for the connection
- **THEN** the server deletes the connection and answers `expires`, because the unreadable token ends at Cookidoo by itself

#### Scenario: Disconnect during a refresh
- **WHEN** another instance is refreshing the tokens of the connection at that moment
- **THEN** the server deletes the connection and answers `expires`, and the other instance revokes its new token

#### Scenario: Delete everything
- **WHEN** the user confirms deleting everything
- **THEN** the user and all connections are deleted, the token of the ticket's connection is revoked at Cookidoo, and the AI clients must sign in again

### Requirement: Daily cleanup
A daily job SHALL delete login attempts older than an hour, expired tickets, connections whose Cookidoo login ended more than 30 days ago, and users without any connection whose record has not changed for an hour. It SHALL only run with the correct `CRON_SECRET`.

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
- **THEN** the login and account addresses answer `unavailable`, tools say that the service is temporarily unavailable, `/mcp` and `/token` answer 503, and no Cookidoo token is refreshed

#### Scenario: Client after an outage
- **WHEN** the database is available again
- **THEN** the AI client continues with its existing connection, without a new sign-in
