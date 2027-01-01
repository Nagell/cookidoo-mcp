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

<<<<<<< HEAD
### Requirement: Rate limiting and logging
The server SHALL apply a best-effort in-memory limit per authenticated user and SHALL never log secrets.

#### Scenario: Too many calls
- **WHEN** a user exceeds 20 tool calls within 10 minutes on one instance
- **THEN** further calls fail with a retry-after message

#### Scenario: Logs
- **WHEN** any request is handled
- **THEN** logs may contain tool name, recipe id and status, but never tokens, passwords, authorization codes, links to the settings page or full request bodies
=======
### Requirement: Recipe image
`create_recipe` and `update_recipe` SHALL accept an optional `image` (https URL or base64 data, JPEG, PNG or WebP, at most 10 MB and 50 megapixels), upload it through Cookidoo's signed upload, and set it on the recipe. The server SHALL check format and size from the image's header before decoding it, and SHALL decode one image at a time per instance.

#### Scenario: Image from URL
- **WHEN** `create_recipe` gets `image: "https://…/photo.jpg"`
- **THEN** the server downloads it, uploads it, and the read-back recipe has a Cookidoo-hosted image

#### Scenario: Image fails
- **WHEN** download or upload fails after the recipe was created
- **THEN** the result contains the id, URL and a warning that the image was not set; the rest of the recipe is kept

#### Scenario: Small file with a huge picture
- **WHEN** an image of less than 10 MB has 16000×16000 pixels
- **THEN** it is refused without being decoded, and the message names its size and the limit

#### Scenario: Other format
- **WHEN** the data is a GIF, TIFF or SVG, whatever type the URL or the base64 prefix names
- **THEN** it is refused, and the message names the accepted formats
>>>>>>> review-fixes

## ADDED Requirements

### Requirement: account_settings
The tool SHALL take no input and return a link to the account page with a ticket for the calling connection, for the user to open in a browser. It SHALL NOT change anything.

#### Scenario: User wants to change the language or disconnect
- **WHEN** the user asks to change the Cookidoo site or language, log in again, disconnect or delete their data
- **THEN** the tool returns the link and says that it works once, is valid for 15 minutes and should not be shared

### Requirement: Recipe size limits
`create_recipe` and `update_recipe` SHALL accept at most 200 ingredients, 200 steps with 100 parts each and 200 hints. A name, ingredient line, chip or label SHALL have at most 500 characters, and the text of a step part or a hint at most 5000.

#### Scenario: Oversized recipe
- **WHEN** a call sends 20,000 ingredient lines
- **THEN** it is refused by the input check, before any recipe work and without contacting Cookidoo

### Requirement: Image downloads stay on the checked address
An image download SHALL connect to the address that was checked as public, so that a host cannot answer the check with a public address and the download with an internal one.

#### Scenario: Host changes its address
- **WHEN** a host resolves to a public address for the check and to a private one afterwards
- **THEN** the download still goes to the checked address or fails

#### Scenario: Silent name server
- **WHEN** the lookup of the host does not answer
- **THEN** the download fails after the same 10 seconds that cover the whole download
