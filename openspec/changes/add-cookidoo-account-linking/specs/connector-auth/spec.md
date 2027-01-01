## MODIFIED Requirements

### Requirement: Google sign-in with allowlist
Only Google accounts whose verified email is in `ALLOWED_EMAILS` SHALL obtain tokens. Personal (non-Workspace) Google accounts SHALL work. A first authorization code SHALL only be issued once the user has a linked Cookidoo account.

#### Scenario: Allowed user
- **WHEN** an allowed user with a linked Cookidoo account completes Google sign-in in the browser opened by Claude Desktop
- **THEN** the server redirects to Claude's callback with a short-lived authorization code and the original `state`, and Claude's token exchange succeeds

#### Scenario: Allowed user without a linked account
- **WHEN** an allowed user without a linked Cookidoo account completes Google sign-in
- **THEN** the server shows the link page first and redirects to Claude's callback after a successful link

#### Scenario: Not allowed
- **WHEN** the Google email is not in the allowlist or not verified
- **THEN** the server shows a plain "not authorised" page, issues no code and does not show the link page

### Requirement: Stateless tokens and revocation
Authorization codes, access tokens and refresh tokens SHALL be signed/encrypted with `AUTH_SECRET` and carry their own expiry; they are not kept in the database.

#### Scenario: Token exchange with PKCE
- **WHEN** Claude exchanges a code with the correct `code_verifier` within 60 seconds
- **THEN** it receives an access token (1 hour) and a refresh token (30 days)

#### Scenario: Wrong verifier or expired code
- **WHEN** the verifier does not match or the code is older than 60 seconds
- **THEN** the token endpoint returns `invalid_grant`

#### Scenario: Removed from allowlist
- **WHEN** an email is removed from `ALLOWED_EMAILS` and its refresh token is used
- **THEN** the refresh is rejected

#### Scenario: Global revocation
- **WHEN** `AUTH_SECRET` is rotated and redeployed
- **THEN** all existing client_ids, codes and tokens become invalid and Claude must reconnect
