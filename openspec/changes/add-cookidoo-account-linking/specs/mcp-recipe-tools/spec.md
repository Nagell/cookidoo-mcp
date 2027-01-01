## MODIFIED Requirements

### Requirement: Label language table
The server SHALL format mode labels and recognise setting-label words from a table selected by the caller's language setting (`de-*` → German, `en-*` → English); other locales SHALL fall back to German and log a warning.

#### Scenario: English mode label
- **WHEN** the locale is `en-GB` and a part is `{mode: {name: "steaming", time_s: 720, speed: "3", accessory: "varoma"}}`
- **THEN** the label is exactly what the web editor writes for that mode in English (captured from the editor's English UI)

### Requirement: Tool set
The MCP server SHALL expose exactly `create_recipe`, `update_recipe`, `get_recipe`, `list_recipes`, `find_image`, `delete_recipe` and `account_settings` over Streamable HTTP at `/mcp`.

#### Scenario: Tool discovery
- **WHEN** Claude lists tools
- **THEN** it receives these tools with zod-derived JSON schemas and descriptions that explain: one setting or mode per action; ingredient chips must match an ingredient line exactly (optionally with shorter chip text); use reverse for stirring without chopping; the label convention of the user's language; do not retry `create_recipe` after an error but use `update_recipe` with the returned id, and after a timeout call `list_recipes` first; put the source and image credit into `hints`; for dishes with several parts, disambiguate repeated ingredients and name the part in the step text; confirm with the user before `delete_recipe`

## ADDED Requirements

### Requirement: account_settings
The tool SHALL take no input and return a link to the account page with a ticket for the calling connection, for the user to open in a browser. It SHALL NOT change anything.

#### Scenario: User wants to change the language or disconnect
- **WHEN** the user asks to change settings, log in again, disconnect or delete their data
- **THEN** the tool returns the link and says that it works once, is valid for 15 minutes and should not be shared
