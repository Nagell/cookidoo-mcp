## ADDED Requirements

### Requirement: ChatGPT as a client
The server SHALL accept `https://chatgpt.com/connector_platform_oauth_redirect` as a known redirect URI, and SHALL NOT accept any other address on `chatgpt.com`.

#### Scenario: ChatGPT registers
- **WHEN** ChatGPT posts to `/register` with this redirect URI
- **THEN** it receives a client_id, like Claude does

#### Scenario: Similar address
- **WHEN** a registration uses another path, a subdomain or `http:` on `chatgpt.com`
- **THEN** it is rejected with `invalid_redirect_uri`

### Requirement: Issuer in the sign-in answer
The metadata SHALL contain `authorization_response_iss_parameter_supported: true`, and every redirect back to a client, with a code or an error, SHALL contain `iss` with exactly the `issuer` from the metadata.

#### Scenario: Successful sign-in
- **WHEN** the server redirects back with a code
- **THEN** the address also contains `state` and `iss`

#### Scenario: Claude still works
- **WHEN** Claude signs in
- **THEN** the additional `iss` changes nothing for it
