## MODIFIED Requirements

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
