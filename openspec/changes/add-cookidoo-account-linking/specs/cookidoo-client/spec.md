## MODIFIED Requirements

### Requirement: App-style authentication
The server SHALL authenticate to Cookidoo using the same flow as the Cookidoo mobile app (authorization code + PKCE against Vorwerk's CIAM, client `mobile-android`, browser User-Agent on login requests). It SHALL send email and password only while a user links an account, and SHALL use the stored tokens of the calling user for everything else.

#### Scenario: First call after cold start
- **WHEN** a tool needs Cookidoo and the instance holds no token for the user
- **THEN** the server loads the user's stored tokens and does not log in

#### Scenario: Two users
- **WHEN** two users call tools on the same instance
- **THEN** each call uses only the caller's own Cookidoo tokens, country and locale

#### Scenario: Expired access token
- **WHEN** a Cookidoo call returns 401 or the token is within 60 seconds of expiry
- **THEN** the server refreshes the token once, stores the new tokens, and retries the original call once

#### Scenario: Concurrent refresh
- **WHEN** several calls for one user, on one or several instances, find the token expiring at the same time
- **THEN** exactly one refresh runs and the others use its result; a rotated refresh token replaces the old one, and a response without one keeps the old one

#### Scenario: Refresh rejected
- **WHEN** Cookidoo refuses the refresh token
- **THEN** the tool returns an error that asks the user to link again at `<BASE_URL>/account`, and no login is attempted

#### Scenario: Cookidoo unreachable during refresh
- **WHEN** the refresh times out or Cookidoo answers 5xx
- **THEN** the stored tokens are kept and the call fails with the stage that failed

#### Scenario: No linked account
- **WHEN** a user with a valid connector token but no linked account calls a tool
- **THEN** the tool returns an error with the address `<BASE_URL>/account` and sends nothing to Cookidoo

#### Scenario: Login blocked
- **WHEN** the login fails while linking (wrong credentials, captcha, bot detection, non-2xx)
- **THEN** the page names the stage that failed, without retry loops and without logging credentials

## REMOVED Requirements

### Requirement: Persistent token cache (conditional)
**Reason**: Tokens are now always stored per user, in the database.
**Migration**: None; the conditional cache was never built.
