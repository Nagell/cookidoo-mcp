## ADDED Requirements

### Requirement: Link a Cookidoo account in the browser
The server SHALL let an allowed user link one Cookidoo account on its own page. Tools SHALL NOT accept Cookidoo credentials.

#### Scenario: Successful link
- **WHEN** a signed-in allowed user submits a correct Cookidoo email and password
- **THEN** the server logs in to Cookidoo once, stores the encrypted tokens with country and locale, and continues to Claude or to `/account`, wherever the user came from

#### Scenario: Wrong credentials
- **WHEN** Cookidoo rejects the login
- **THEN** the page shows an error, keeps the email but not the password, and stores nothing

#### Scenario: No valid sign-in
- **WHEN** the form is opened or submitted without a valid sealed request and the matching cookie
- **THEN** the server refuses it and sends nothing to Cookidoo

#### Scenario: Too many attempts
- **WHEN** a user submits the form more than 5 times within 15 minutes on one instance
- **THEN** the server refuses further attempts without contacting Cookidoo

### Requirement: No stored password
The server SHALL use the Cookidoo password only for the login in the same request and SHALL NOT store or log it.

#### Scenario: After linking
- **WHEN** an account was linked
- **THEN** neither the database nor the logs contain the password

### Requirement: Encrypted token storage
Cookidoo tokens SHALL be stored encrypted under `CREDENTIALS_KEY`, separate from `AUTH_SECRET`, and bound to the user's email.

#### Scenario: Row copied to another user
- **WHEN** encrypted tokens are read from the row of a different email
- **THEN** the server refuses them

#### Scenario: AUTH_SECRET rotated
- **WHEN** `AUTH_SECRET` changes
- **THEN** users sign in to the connector again and their linked accounts still work

### Requirement: Clear notice
The link page SHALL say, visible without opening anything, that the password is used once and not stored, that an encrypted access key is stored, and that the page is not from Vorwerk. An accordion SHALL explain what is stored, where, for how long, who runs the server and how to delete it, in German and English.

#### Scenario: Page opened
- **WHEN** the link page is shown
- **THEN** the short notice is visible and the accordion is closed

### Requirement: Account page
`/account` SHALL require Google sign-in with the allowlist, show whether a Cookidoo account is linked, and offer linking again and disconnecting.

#### Scenario: Disconnect
- **WHEN** the user confirms disconnecting
- **THEN** the server asks Cookidoo to revoke the refresh token and deletes the row, even if the revocation fails

#### Scenario: Expired links
- **WHEN** an account is linked and other rows have a refresh token that expired more than 30 days ago
- **THEN** those rows are deleted
