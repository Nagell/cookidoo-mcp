## ADDED Requirements

### Requirement: Cookidoo login as sign-in
An authorization code SHALL only be issued after a successful Cookidoo login on the server's own page. Every Cookidoo account that can log in with email and password SHALL be accepted.

#### Scenario: Successful sign-in
- **WHEN** a user completes the Cookidoo login in the browser opened by Claude Desktop
- **THEN** the server redirects to Claude's callback with a short-lived authorization code and the original `state`, and Claude's token exchange succeeds

#### Scenario: Failed login
- **WHEN** Cookidoo rejects the login
- **THEN** the server issues no code and the user can try again

### Requirement: Encrypted connector tokens and revocation
Authorization codes, access tokens and refresh tokens SHALL be encrypted with `AUTH_SECRET`, carry their own expiry, the user id, the connection id and its key, and SHALL NOT be kept in the database. An authorization code SHALL work once; only its random id is remembered until it expires.

#### Scenario: Token exchange with PKCE
- **WHEN** Claude exchanges a code with the correct `code_verifier` within 60 seconds
- **THEN** it receives an access token (1 hour) and a refresh token (30 days)

#### Scenario: Wrong verifier or expired code
- **WHEN** the verifier does not match or the code is older than 60 seconds
- **THEN** the token endpoint returns `invalid_grant`

#### Scenario: Code used twice
- **WHEN** a code that was already exchanged is sent again, or several times at once
- **THEN** only the first exchange gets tokens, and every other gets `invalid_grant`

#### Scenario: Code in the wrong hands
- **WHEN** someone sends a code with a wrong verifier, or for another client or redirect address
- **THEN** they get `invalid_grant`, and the code still works for the client it belongs to

#### Scenario: Connection deleted
- **WHEN** a token is used whose connection no longer exists
- **THEN** `/mcp` answers a `POST` with 401, the token endpoint returns `invalid_grant`, and Claude must sign in again. The connection is looked up on every `POST`, so this takes effect at once

#### Scenario: Global revocation
- **WHEN** `AUTH_SECRET` is rotated and redeployed
- **THEN** all existing client_ids, codes and tokens become invalid, Claude must reconnect and every user logs in to Cookidoo again

### Requirement: Only POST on /mcp
`/mcp` SHALL answer every method except `POST` with 405 and `Allow: POST` when the token is valid, without using the database. It SHALL NOT offer an event stream.

#### Scenario: Idle client
- **WHEN** a connected client sends `GET` to open an event stream
- **THEN** it gets 405, does not try again, and the database can pause

#### Scenario: Looking for the sign-in
- **WHEN** a client sends `GET` without a valid token
- **THEN** the server answers 401 with `WWW-Authenticate`, as for a `POST`

### Requirement: Issuer in the sign-in answer
The metadata SHALL contain `authorization_response_iss_parameter_supported: true`, and every redirect back to a client, with a code or an error, SHALL contain `iss` with exactly the `issuer` from the metadata.

#### Scenario: Successful sign-in
- **WHEN** the server redirects back with a code
- **THEN** the address also contains `state` and `iss`

#### Scenario: Refused request
- **WHEN** a known client asks without PKCE S256, for another response type or for another resource
- **THEN** the server redirects back with `error`, `state` and `iss`

## MODIFIED Requirements

### Requirement: Stateless dynamic client registration
The server SHALL register clients without storage by returning a signed client_id, and SHALL only accept known redirect URIs.

#### Scenario: Claude registers
- **WHEN** Claude posts to `/register` with redirect URI `https://claude.ai/api/mcp/auth_callback` (or `https://claude.com/api/mcp/auth_callback`)
- **THEN** it receives a client_id that encodes and signs the redirect URIs

#### Scenario: ChatGPT registers
- **WHEN** ChatGPT posts to `/register` with redirect URI `https://chatgpt.com/connector_platform_oauth_redirect`
- **THEN** it receives a client_id in the same way

#### Scenario: Foreign redirect URI
- **WHEN** a registration uses any other non-loopback redirect URI, such as another path or a subdomain of `chatgpt.com`
- **THEN** it is rejected with `invalid_redirect_uri`

## REMOVED Requirements

### Requirement: Google sign-in with allowlist
**Reason**: Every user now has their own Cookidoo account, and its login identifies them.
**Migration**: Users sign in again with Cookidoo. `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ALLOWED_EMAILS` are no longer read.

### Requirement: Stateless tokens and revocation
**Reason**: Replaced by "Encrypted connector tokens and revocation": the allowlist is gone, and tokens now carry a connection and its key.
**Migration**: Tokens issued before this change are refused, so Claude asks for a new sign-in.
