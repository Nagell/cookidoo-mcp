# mcp-recipe-tools Specification

## Purpose

The MCP tools Claude uses to create, read, update, list and delete Created Recipes and to find openly licensed photos, including how steps, settings, modes, chips, devices and images are validated before anything reaches Cookidoo.

## Requirements

### Requirement: Tool set
The MCP server SHALL expose exactly `create_recipe`, `update_recipe`, `get_recipe`, `list_recipes`, `find_image` and `delete_recipe` over Streamable HTTP at `/mcp`.

#### Scenario: Tool discovery
- **WHEN** Claude lists tools
- **THEN** it receives these tools with zod-derived JSON schemas and descriptions that explain: one setting or mode per action; ingredient chips must match an ingredient line exactly (optionally with shorter chip text); use reverse for stirring without chopping; the label convention of the configured language; do not retry `create_recipe` after an error but use `update_recipe` with the returned id, and after a timeout call `list_recipes` first; put the source and image credit into `hints`; for dishes with several parts, disambiguate repeated ingredients and name the part in the step text; confirm with the user before `delete_recipe`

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

### Requirement: Mode parts
A step part MAY be `{mode: {name, …values}}` for `dough`, `turbo`, `browning`, `steaming`, `blend`, `warm_up` or `rice_cooker`. The server SHALL validate the values against the Cookidoo editor's ranges, build the label from the label table, and attach a `MODE` annotation covering exactly that label.

#### Scenario: Steaming in the Varoma
- **WHEN** a part is `{mode: {name: "steaming", time_s: 720, speed: "3", accessory: "varoma"}}` with locale de-DE
- **THEN** the step text contains `Dampfgaren /12 Min.` and the annotation is `{type: "MODE", name: "steaming", data: {time: 720, speed: "3", direction: "CW", accessory: "Varoma"}}`

#### Scenario: Steaming defaults to the Varoma
- **WHEN** a steaming mode part has no `accessory`
- **THEN** the annotation uses `accessory: "Varoma"`

#### Scenario: Browning
- **WHEN** a part is `{mode: {name: "browning", time_s: 600, temp: 160, power: "intense"}}`
- **THEN** the label is `Anbraten ` and data is `{time: 600, temperature: {value: "160", unit: "C"}, power: "Intense"}`

#### Scenario: Rice cooker
- **WHEN** a part is `{mode: {name: "rice_cooker"}}`
- **THEN** the label is `Reis kochen ` and the annotation has no `data` key

#### Scenario: Values outside the editor's ranges
- **WHEN** turbo time is not 0.5/1/2 s or pulses not 1–9; browning temp not 140–160 in 5° steps or power missing; steaming speed not soft/0.5–5 or accessory not varoma/basket/both; blend speed not 6–8 in 0.5 steps; warm_up temp not in the editor's 37–90 °C list or speed not soft/1/2; dough time ≤ 0 or above 20 min; browning time above 30 min; steaming time above 99 min; blend time below 10 s or above 5 min; a time given for warm_up or rice_cooker
- **THEN** the tool fails before any API call and names the allowed values

#### Scenario: Unknown mode
- **WHEN** a mode name is not one of the seven
- **THEN** the tool fails before any API call (the API would store it without complaint)

#### Scenario: Read back
- **WHEN** `get_recipe` reads a step with a `MODE` annotation of a known name
- **THEN** it returns a mode part with the same values, so the step round-trips through `update_recipe`

### Requirement: Device rules
The server SHALL allow a mode or temperature only if every device in `tools` (default `["TM7"]`) offers it in the Cookidoo editor, and SHALL encode manual Varoma the way the editor does.

#### Scenario: Browning or steaming on TM6
- **WHEN** `tools` contains TM6 or TM5 and a step has a `browning` or `steaming` mode part
- **THEN** the tool fails before any API call and says the mode needs TM7 only

#### Scenario: Manual Varoma with TM7
- **WHEN** a manual setting has `temp: "varoma"` and `tools` contains TM7
- **THEN** the tool fails before any API call and points to the `steaming` mode

#### Scenario: Manual Varoma on TM6
- **WHEN** `tools` is `["TM6"]` and a manual setting has `temp: "varoma"`, speed 2
- **THEN** the TTS annotation has `temperature: {value: "varoma", unit: "C"}`

#### Scenario: Manual Varoma on TM5
- **WHEN** `tools` is `["TM5"]` and a manual setting has `temp: "varoma"`
- **THEN** the TTS annotation has `temperature: {value: "varoma"}` without `unit`

#### Scenario: Varoma counts as heat
- **WHEN** a manual Varoma setting has a speed above 6
- **THEN** the tool fails before any API call

#### Scenario: Manual time limit
- **WHEN** a manual setting is longer than 99 minutes
- **THEN** the tool fails before any API call and names the limit

### Requirement: Free chip text
An ingredient part MAY carry `text`. The step SHALL show `text`, and the `INGREDIENT` annotation SHALL cover `text` with `data.description` equal to the ingredient line.

#### Scenario: Short chip text
- **WHEN** a part is `{ingredient: "2 Zwiebeln, halbiert", text: "Zwiebeln"}`
- **THEN** the step contains `Zwiebeln`, covered by an annotation with description `2 Zwiebeln, halbiert`

#### Scenario: No text
- **WHEN** `text` is omitted
- **THEN** the chip covers the ingredient line verbatim, as in v1

### Requirement: Label language table
The server SHALL format mode labels and recognise setting-label words from a table selected by `COOKIDOO_LOCALE` (`de-*` → German, `en-*` → English); other locales SHALL fall back to German and log a startup warning.

#### Scenario: English mode label
- **WHEN** the locale is `en-GB` and a part is `{mode: {name: "steaming", time_s: 720, speed: "3", accessory: "varoma"}}`
- **THEN** the label is exactly what the web editor writes for that mode in English (captured from the editor's English UI)

### Requirement: Recipe image
`create_recipe` and `update_recipe` SHALL accept an optional `image` (https URL or base64 data, JPEG, PNG or WebP, at most 10 MB), upload it through Cookidoo's signed upload, and set it on the recipe.

#### Scenario: Image from URL
- **WHEN** `create_recipe` gets `image: "https://…/photo.jpg"`
- **THEN** the server downloads it, uploads it, and the read-back recipe has a Cookidoo-hosted image

#### Scenario: Image fails
- **WHEN** download or upload fails after the recipe was created
- **THEN** the result contains the id, URL and a warning that the image was not set; the rest of the recipe is kept

### Requirement: delete_recipe with name confirmation
The server SHALL expose `delete_recipe(id, confirm_name)`, annotated as destructive, that deletes exactly one recipe only when `confirm_name` equals the recipe's current name. This supersedes v1's "no delete tool" rule.

#### Scenario: Matching name
- **WHEN** `delete_recipe` is called with an id and its exact current name
- **THEN** the recipe is deleted and the result names it

#### Scenario: Name mismatch
- **WHEN** `confirm_name` differs from the recipe's name (case, spacing or wording)
- **THEN** nothing is deleted and the error shows the actual name

#### Scenario: Claude asks first
- **WHEN** Claude lists the tools
- **THEN** `delete_recipe` carries `destructiveHint: true`, and its description says to confirm with the user before calling it

### Requirement: Image search with open licenses
The server SHALL expose `find_image(query, allow_nc?)` that searches Openverse and returns up to 5 candidates with image URL, license, license URL, author and source page, limited to CC0, PDM, CC-BY and CC-BY-SA; with `allow_nc: true` it also returns CC-BY-NC and CC-BY-NC-SA. The tool description tells Claude to pick the best candidate itself and name it with its credit.

#### Scenario: Non-commercial only on request
- **WHEN** `find_image` is called without `allow_nc`
- **THEN** no candidate has an NC license; with `allow_nc: true`, NC candidates may appear and their credit names the license

#### Scenario: Candidates
- **WHEN** Claude calls `find_image("Fava Santorini")`
- **THEN** it receives candidates with license and attribution fields, and no candidate without a reusable license

### Requirement: Square images and attribution
Before upload, every image SHALL be cropped to a centred square (JPEG); when the image came from `find_image` with a license that requires credit, the server SHALL append the credit line to the hints, in the label language: `Bild: "<title>" von <author>, <license> (<license URL>), Quelle: <source>` (English: `Image: … by …, Source: …`).

#### Scenario: Landscape photo
- **WHEN** a 1600×900 image is uploaded
- **THEN** the stored image is the centred 900×900 square

#### Scenario: CC-BY image
- **WHEN** `create_recipe` uses an image found with `find_image` under CC-BY
- **THEN** the hints contain the credit line, even if Claude did not add it
