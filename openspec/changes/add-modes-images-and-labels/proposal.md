# Proposal: add-modes-images-and-labels

## Why

v1 (`add-cookidoo-mcp-server`) writes manual settings and ingredient chips and works end to end on the TM7. Official recipes also use the TM7 modes (Teig kneten, Turbo, Anbraten, Dampfgaren …), a recipe image, and chips whose step text differs from the ingredient line. All formats are now captured (references §6–§9 of the v1 change), so the remaining follow-ups go into one change to keep planning cost low.

## What Changes

- **Modes** in steps: `dough`, `turbo`, `browning`, `steaming`, `blend`, `warm_up`, `rice_cooker`. Claude sends structured values; the server validates them against the editor's ranges and builds the exact editor label (name + symbol + values), deterministically, without an LLM. Unknown mode names are rejected (the API accepts any).
- **Varoma** becomes available through `steaming` (accessory Varoma / Gareinsatz / both). Manual Varoma only for recipes without TM7 (TM6/TM5 only), as the editor does.
- **Device rules**: the `tools` field (TM7 / TM6 / TM5, default TM7) decides which modes and temperatures are allowed. A value is allowed only if every selected device offers it; browning and steaming need TM7 only.
- **Editor time limits**: each mode and manual setting is checked against the editor's maximum (and blend's minimum) before any API call.
- **Free chip text**: an ingredient part may carry `text` ("Zwiebeln") that differs from the ingredient line ("2 Zwiebeln, halbiert").
- **Recipe image**: optional image (URL or base64) on `create_recipe` / `update_recipe`, uploaded through Cookidoo's signed Cloudinary flow.
- **Image search**: `find_image(query)` returns openly licensed photos (Openverse: CC0, public domain, CC-BY, CC-BY-SA; NC licenses only on request) with license, author and source. Claude picks the best candidate and names its credit. Every uploaded image is cropped to a centred square; for licenses that require it, the credit is appended to the hints automatically.
- **Delete with confirmation**: `delete_recipe(id, confirm_name)` deletes one recipe only when `confirm_name` equals its exact name; marked destructive so Claude asks the user first. No bulk delete. This replaces v1's "no delete" rule.
- **Label language table**: German (de) and English (en), chosen by `COOKIDOO_LOCALE`; drives mode labels and the setting-label symbol words and warnings. Both are captured from the web editor (its language switch), so English is verified too.
- **Investigation only**: Slow Cooking and other TM7-only modes not offered in the created-recipe editor. Ship only if a verified annotation name is found.
- **Conditional**: persistent Cookidoo token cache (Vercel KV), built only if Cloudflare starts blocking logins.

## Capabilities

- `mcp-recipe-tools` (extended): mode parts, chip text, image input, label tables.
- `cookidoo-client` (extended): image upload, single-recipe delete.

## Impact

- Tool schemas gain optional fields; existing calls keep working.
- `src/recipe-builder.ts` gains a mode table and a label formatter; `src/cookidoo.ts` gains the image upload.
- New dependency `sharp` for the square crop. No new required env vars.
- Order: the branch `fix/yield-decimals-and-devices` (the `tools` enum and decimal yield in the tool schema) is merged before this change is applied. `add-cookidoo-mcp-server` is archived (specs synced) before this change is applied, so the delete and tool-set changes modify the main specs instead of clashing with v1. KV only if the conditional item is triggered.

## Out of Scope

- Ingredient and step groups (the editor has none; every step item shows as a checkbox on the device anyway).
- Renaming recipes; bulk deletion.
- Label languages other than de and en.
