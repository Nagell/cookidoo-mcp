# mcp-recipe-tools

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Tool set
The MCP server SHALL expose exactly `create_recipe`, `update_recipe`, `get_recipe`, `list_recipes`, `find_image` and `delete_recipe` over Streamable HTTP at `/mcp`.

#### Scenario: Tool discovery
- **WHEN** Claude lists tools
- **THEN** it receives these tools with zod-derived JSON schemas and descriptions that explain: one setting or mode per action; ingredient chips must match an ingredient line exactly (optionally with shorter chip text); use reverse for stirring without chopping; the label convention of the configured language; do not retry `create_recipe` after an error but use `update_recipe` with the returned id, and after a timeout call `list_recipes` first; put the source and image credit into `hints`; for dishes with several parts, disambiguate repeated ingredients and name the part in the step text; confirm with the user before `delete_recipe`
