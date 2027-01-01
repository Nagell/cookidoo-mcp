## MODIFIED Requirements

### Requirement: Google sign-in with allowlist
Only Google accounts with a verified email SHALL obtain tokens. `ALLOWED_EMAILS` SHALL either list the allowed emails or be exactly `*`, which allows every verified email; a missing or empty value SHALL stop startup. Personal (non-Workspace) Google accounts SHALL work. A first authorization code SHALL only be issued after a successful Cookidoo login.

#### Scenario: Allowed user
- **WHEN** an allowed user completes Google sign-in and the Cookidoo login in the browser opened by Claude Desktop
- **THEN** the server redirects to Claude's callback with a short-lived authorization code and the original `state`, and Claude's token exchange succeeds

#### Scenario: Open sign-in
- **WHEN** `ALLOWED_EMAILS` is `*` and any Google account with a verified email signs in
- **THEN** the server shows the Cookidoo login page

#### Scenario: Not allowed
- **WHEN** the Google email is not verified, or a list is set and the email is not on it
- **THEN** the server shows a plain "not authorised" page, issues no code and does not show the Cookidoo login page

### Requirement: Stateless tokens and revocation
Authorization codes, access tokens and refresh tokens SHALL be encrypted with `AUTH_SECRET`, carry their own expiry, the connection id and its key, and SHALL NOT be kept in the database.

#### Scenario: Token exchange with PKCE
- **WHEN** Claude exchanges a code with the correct `code_verifier` within 60 seconds
- **THEN** it receives an access token (1 hour) and a refresh token (30 days)

#### Scenario: Wrong verifier or expired code
- **WHEN** the verifier does not match or the code is older than 60 seconds
- **THEN** the token endpoint returns `invalid_grant`

#### Scenario: Removed from allowlist
- **WHEN** a list is set, an email is not on it and its refresh token is used
- **THEN** the refresh is rejected

#### Scenario: Connection deleted
- **WHEN** a token is used whose connection no longer exists
- **THEN** `/mcp` answers 401, the token endpoint returns `invalid_grant`, and Claude must sign in again

#### Scenario: Global revocation
- **WHEN** `AUTH_SECRET` is rotated and redeployed
- **THEN** all existing client_ids, codes and tokens become invalid, Claude must reconnect and every user logs in to Cookidoo again
