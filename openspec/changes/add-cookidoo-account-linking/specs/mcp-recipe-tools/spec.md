## MODIFIED Requirements

### Requirement: Label language table
The server SHALL format mode labels and recognise setting-label words from a table selected by the locale of the caller's Cookidoo site (`de-*` → German, `en-*` → English); other locales SHALL fall back to German and log a warning.

#### Scenario: English mode label
- **WHEN** the locale is `en-GB` and a part is `{mode: {name: "steaming", time_s: 720, speed: "3", accessory: "varoma"}}`
- **THEN** the label is exactly what the web editor writes for that mode in English (captured from the editor's English UI)

### Requirement: Tool set
The MCP server SHALL expose exactly `create_recipe`, `update_recipe`, `get_recipe`, `list_recipes`, `find_image`, `delete_recipe` and `account_settings` over Streamable HTTP at `/mcp`.

#### Scenario: Tool discovery
- **WHEN** Claude lists tools
- **THEN** it receives these tools with zod-derived JSON schemas and descriptions that explain: one setting or mode per action; ingredient chips must match an ingredient line exactly (optionally with shorter chip text); use reverse for stirring without chopping; the label convention of the user's language; do not retry `create_recipe` after an error but use `update_recipe` with the returned id, and after a timeout call `list_recipes` first; put the source and image credit into `hints`; for dishes with several parts, disambiguate repeated ingredients and name the part in the step text; confirm with the user before `delete_recipe`

### Requirement: Rate limiting and logging
The server SHALL apply a best-effort in-memory limit per authenticated user and SHALL never log secrets.

#### Scenario: Too many calls
- **WHEN** a user exceeds 20 tool calls within 10 minutes on one instance
- **THEN** further calls fail with a retry-after message

#### Scenario: Logs
- **WHEN** any request is handled
- **THEN** logs may contain tool name, recipe id and status, but never tokens, passwords, authorization codes, links to the settings page or full request bodies

## ADDED Requirements

### Requirement: account_settings
The tool SHALL take no input and return a link to the account page with a ticket for the calling connection, for the user to open in a browser. It SHALL NOT change anything.

#### Scenario: User wants to change the language or disconnect
- **WHEN** the user asks to change the Cookidoo site or language, log in again, disconnect or delete their data
- **THEN** the tool returns the link and says that it works once, is valid for 15 minutes and should not be shared

### Requirement: Image downloads stay on the checked address
An image download SHALL connect to the address that was checked as public, so that a host cannot answer the check with a public address and the download with an internal one.

#### Scenario: Host changes its address
- **WHEN** a host resolves to a public address for the check and to a private one afterwards
- **THEN** the download still goes to the checked address or fails
