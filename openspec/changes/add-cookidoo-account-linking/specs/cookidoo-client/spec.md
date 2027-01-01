## MODIFIED Requirements

### Requirement: App-style authentication
The server SHALL authenticate to Cookidoo using the same flow as the Cookidoo mobile app (authorization code + PKCE against Vorwerk's CIAM, client `mobile-android`, browser User-Agent on login requests). It SHALL send email and password only while a user logs in on the server's page, and SHALL use the stored tokens of the calling connection for everything else.

#### Scenario: First call after cold start
- **WHEN** a tool needs Cookidoo and the instance holds no token for the connection
- **THEN** the server loads and decrypts the connection's stored tokens and does not log in

#### Scenario: Two users
- **WHEN** two users call tools on the same instance
- **THEN** each call uses only the caller's own Cookidoo tokens and site

#### Scenario: Expired access token
- **WHEN** a Cookidoo call returns 401 or the token is within 60 seconds of expiry
- **THEN** the server refreshes the token once, stores the new tokens, and retries the original call once

#### Scenario: Concurrent refresh
- **WHEN** several calls for one connection, on one or several instances, find the token expiring at the same time
- **THEN** exactly one refresh runs, and the others use its result or ask to try again after 20 seconds; a rotated refresh token replaces the old one, and a response without one keeps the old one

#### Scenario: Refresh rejected
- **WHEN** Cookidoo refuses the refresh token with `invalid_grant` and no newer tokens were saved meanwhile
- **THEN** the tool returns an error that asks the user to log in again and carries a link to `/account` with a ticket, and no login is attempted

#### Scenario: Refresh lost to another instance
- **WHEN** Cookidoo refuses the refresh token because another instance already replaced it
- **THEN** the server uses the newer stored tokens and the user notices nothing

#### Scenario: Cookidoo unreachable during refresh
- **WHEN** the refresh times out, Cookidoo answers 5xx, or any answer, also a 400 or 401, comes without `invalid_grant`
- **THEN** the stored tokens are kept and the call fails with the stage that failed

#### Scenario: Login blocked
- **WHEN** the login fails while linking (wrong credentials, captcha, bot detection, non-2xx)
- **THEN** the login endpoint answers `invalid_credentials` or `cookidoo_unavailable`, and the log names the stage that failed, without retry loops and without credentials

## REMOVED Requirements

### Requirement: Persistent token cache (conditional)
**Reason**: Tokens are now always stored per connection, in the database.
**Migration**: None; the conditional cache was never built.
