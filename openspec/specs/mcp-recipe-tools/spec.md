# mcp-recipe-tools Specification

## Purpose

TBD - created by archiving change add-cookidoo-mcp-server. Update Purpose after archive.

## Requirements

### Requirement: Tool set
The MCP server SHALL expose exactly `create_recipe`, `update_recipe`, `get_recipe` and `list_recipes` over Streamable HTTP at `/mcp`.

#### Scenario: Tool discovery
- **WHEN** Claude lists tools
- **THEN** it receives these tools with zod-derived JSON schemas and descriptions that explain: one setting per action; ingredient chips must match an ingredient line exactly; use reverse for stirring without chopping; the de-DE label convention as an example (`3 Sek./Stufe 5`, `5 Min./120°C/Stufe 1`, reverse with U+E003: `3 Min./120°C//Stufe 1`); do not retry `create_recipe` after an error but use `update_recipe` with the returned id, and after a timeout call `list_recipes` first to see whether the recipe already exists; put the source and image credit into `hints`; for dishes with several parts, disambiguate repeated ingredients (`100 g Butter, für den Teig` / `50 g Butter, für die Glasur`) and name the part in the step text (`Für die Glasur: …`)

### Requirement: Structured steps to Cookidoo annotations
The server SHALL accept steps as ordered parts (`text`, `ingredient`, `setting`), join the caller-written text, and compute annotation offsets and lengths in UTF-16 code units. The server SHALL NOT generate step text. The part type SHALL be a union that can gain a `mode` variant later without breaking existing input.

#### Scenario: Setting with caller text
- **WHEN** a part is `{setting:{time_s:180,temp:120,speed:"1",reverse:true,text:"3 Min./120°C//Stufe 1"}}` (with U+E003)
- **THEN** the step text contains `text` verbatim and a `TTS` annotation `{time:180,speed:"1",direction:"CCW",temperature:{value:"120",unit:"C"}}` covers exactly that text

#### Scenario: Reverse symbol filled in
- **WHEN** a setting has `reverse: true` and its text is `15 Min./100°C/Linkslauf/Stufe 1`, `15 Min./100°C//Stufe 1` or `15 Min./100°C/Stufe 1`
- **THEN** the stored text is `15 Min./100°C/\uE003/Stufe 1`; a text that already contains U+E003 is left unchanged

#### Scenario: Soft symbol filled in
- **WHEN** a setting has `speed: "soft"` and its text is `20 Min./120°C/\uE003/Stufe soft`, `…/Stufe sanft`, `…/Stufe 1` or has no "Stufe"
- **THEN** the stored text ends in `Stufe \uE002` (appended as `/Stufe \uE002` when "Stufe" is missing); a text that already contains U+E002 is left unchanged

#### Scenario: Label says reverse or soft without the flag
- **WHEN** a setting text contains "Linkslauf", "reverse" or U+E003 without `reverse: true`, or "soft", "sanft", "gentle" or U+E002 without `speed: "soft"`
- **THEN** the call proceeds and the result contains a warning naming the step and the missing field; English words ("reverse", "speed soft") are replaced by the symbols like the German ones

#### Scenario: Setting without temperature or reverse
- **WHEN** a part is `{setting:{time_s:3,speed:"5",text:"3 Sek./Stufe 5"}}`
- **THEN** the annotation has no temperature and no direction

#### Scenario: Missing setting text
- **WHEN** a setting part has no `text` or an empty one
- **THEN** the tool fails before any API call

#### Scenario: Text does not mention the values
- **WHEN** a setting's `text` does not contain the speed value (skipped for `soft`; `.` and `,` count as equal), the temperature number (skipped when unset), or the time as total seconds or as whole minutes plus remaining seconds
- **THEN** the call proceeds and the result contains a warning naming the step and the missing value

#### Scenario: Several cooking actions in one step
- **WHEN** a step contains more than one setting (e.g. mixing and then cooking)
- **THEN** the call proceeds and the result contains a warning recommending one action per step; ingredient chips plus one action in a step give no warning

#### Scenario: Ingredient chip
- **WHEN** a part is `{ingredient:"2 Zwiebeln, halbiert"}` and that string is in the recipe's ingredients
- **THEN** the text contains it verbatim and an `INGREDIENT` annotation with `data.description` equal to it covers it

#### Scenario: Unknown ingredient
- **WHEN** an ingredient part does not match any ingredient line exactly
- **THEN** the tool fails before any API call and names the mismatching part and the closest ingredient

#### Scenario: Invalid setting
- **WHEN** temperature is not one of 37, 40–120 in 5° steps or 98 (140–160 °C exists only in the Anbraten mode; the API rejects it for a manual setting), or speed is not soft/0.5–10, or time ≤ 0
- **THEN** the tool fails before any API call with the allowed values

#### Scenario: Varoma
- **WHEN** a setting asks for Varoma
- **THEN** the tool fails before any API call with a message that Varoma is not supported yet (the spike showed a TTS annotation without temperature is stored as a plain time/speed setting; Varoma comes with the steaming mode in the follow-up)

#### Scenario: High speed with high heat
- **WHEN** any temperature is set and speed > 6
- **THEN** the tool fails with a message that the Cookidoo web editor disables speeds above 6 when a temperature is set (seen at 37 °C and 120 °C; the API itself accepts 120 °C/speed 7, so this mirrors the editor)

### Requirement: create_recipe
`create_recipe` SHALL create the recipe, write ingredients, steps, `tools:["TM7"]` and the optional metadata, read it back, and return id, URL and warnings.

#### Scenario: Optional metadata
- **WHEN** Claude passes `prep_time_s`, `total_time_s`, `yield {value, unit}` or `hints` (list of lines)
- **THEN** they are written as `prepTime`, `cookTime` (= total − prep), `totalTime` in seconds, `yield {value, unitText}` and `hints` joined by newlines

#### Scenario: Invalid metadata
- **WHEN** a time is negative, `prep_time_s` exceeds `total_time_s`, or `yield.value` is not a positive integer
- **THEN** the tool fails before any API call

#### Scenario: Happy path
- **WHEN** Claude calls `create_recipe` with name, ingredients and steps
- **THEN** the result contains `id`, `url` = `https://cookidoo.<country>/created-recipes/<locale>/<id>`, warnings, and the step count read back equals the step count sent

#### Scenario: Partial failure
- **WHEN** creation succeeds but any later call fails
- **THEN** the result is an error that includes the created id and URL so the user can fix it with `update_recipe` or remove it manually

### Requirement: update_recipe, get_recipe, list_recipes
The server SHALL allow replacing ingredients and steps (together) and, independently, tools, times, yield and hints of an existing recipe, and reading and listing recipes, without deleting or renaming anything.

#### Scenario: Update content
- **WHEN** `update_recipe` is called with an id, ingredients and steps
- **THEN** both are patched and the read-back result is returned

#### Scenario: Steps or ingredients alone
- **WHEN** `update_recipe` is called with only steps or only ingredients
- **THEN** the tool fails before any API call and says both must be sent together

#### Scenario: Metadata alone
- **WHEN** `update_recipe` is called with an id and only some of `tools`, times, yield or hints
- **THEN** only those fields are patched

#### Scenario: Rename
- **WHEN** `update_recipe` is called with a name
- **THEN** the schema rejects it (no `name` field)

#### Scenario: Read
- **WHEN** `get_recipe` is called
- **THEN** it returns name, ingredients, steps with decoded annotations (read with the full-view Accept header), tools, times, yield and hints; if a response carries no annotations, the steps are plain text with a note

#### Scenario: List
- **WHEN** `list_recipes` is called
- **THEN** it returns id, name, modified date and URL per recipe, plus the account's recipe limit

### Requirement: Cookidoo errors surfaced
The server SHALL pass Cookidoo rejections back to Claude in a form it can act on.

#### Scenario: Text moderation
- **WHEN** Cookidoo rejects content because it "has not passed text moderation"
- **THEN** the tool error says the text was rejected by Cookidoo's moderation and, after a create, includes the recipe id and URL

### Requirement: Rate limiting and logging
The server SHALL apply a best-effort in-memory limit per authenticated user and SHALL never log secrets.

#### Scenario: Too many calls
- **WHEN** a user exceeds 20 tool calls within 10 minutes on one instance
- **THEN** further calls fail with a retry-after message

#### Scenario: Logs
- **WHEN** any request is handled
- **THEN** logs may contain tool name, recipe id and status, but never tokens, passwords, Google codes or full request bodies
