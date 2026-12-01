# connector-auth Specification

## Purpose

How Claude connects to the server: a stateless OAuth 2.1 authorization server (metadata, dynamic client registration, PKCE) that signs users in with Google, lets only allowlisted emails through and protects `/mcp` with bearer tokens.

## Requirements

### Requirement: OAuth discovery for Claude custom connectors
The server SHALL publish protected-resource and authorization-server metadata compatible with Claude custom connectors (DCR, PKCE S256, public clients).

#### Scenario: Unauthenticated MCP request
- **WHEN** `/mcp` is called without a valid bearer token
- **THEN** the server responds 401 with `WWW-Authenticate: Bearer resource_metadata="<BASE_URL>/.well-known/oauth-protected-resource"`

#### Scenario: Browser visit
- **WHEN** a browser opens `/mcp` (a `GET` that accepts `text/html`, without `Authorization` and without `text/event-stream`)
- **THEN** the server redirects to `/`, a page in German and English that shows this server's `/mcp` address and how to add it to Claude

#### Scenario: Metadata
- **WHEN** Claude fetches `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`
- **THEN** they list the authorization, token and registration endpoints, `code_challenge_methods_supported: ["S256"]`, `token_endpoint_auth_methods_supported: ["none"]`, grant types `authorization_code` and `refresh_token`

### Requirement: Stateless dynamic client registration
The server SHALL register clients without storage by returning a signed client_id, and SHALL only accept known redirect URIs.

#### Scenario: Claude registers
- **WHEN** Claude posts to `/register` with redirect URI `https://claude.ai/api/mcp/auth_callback` (or `https://claude.com/api/mcp/auth_callback`)
- **THEN** it receives a client_id that encodes and signs the redirect URIs

#### Scenario: Foreign redirect URI
- **WHEN** a registration uses any other non-loopback redirect URI
- **THEN** it is rejected with `invalid_redirect_uri`

### Requirement: Google sign-in with allowlist
Only Google accounts whose verified email is in `ALLOWED_EMAILS` SHALL obtain tokens. Personal (non-Workspace) Google accounts SHALL work.

#### Scenario: Allowed user
- **WHEN** an allowed user completes Google sign-in in the browser opened by Claude Desktop
- **THEN** the server redirects to Claude's callback with a short-lived authorization code and the original `state`, and Claude's token exchange succeeds

#### Scenario: Not allowed
- **WHEN** the Google email is not in the allowlist or not verified
- **THEN** the server shows a plain "not authorised" page and issues no code

### Requirement: Stateless tokens and revocation
Authorization codes, access tokens and refresh tokens SHALL be signed/encrypted with `AUTH_SECRET` and carry their own expiry; no database is used.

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
