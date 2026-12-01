# Tasks: add-modes-images-and-labels

## 0. Order
- [x] 0.1 Archive `add-cookidoo-mcp-server` (after the README review) so its specs land in `openspec/specs/`; then turn this change's delete and tool-set requirements into MODIFIED requirements with `openspec-update-change` and rerun the plan check

## 1. Labels and modes
- [x] 1.0 Capture the English editor labels: switch the editor language, save each mode and a few manual settings once, record label text and units (done 2026-11-29 by the editor crawl; see `editor-inventory.md`, English column and "Where the editor's texts come from")
- [x] 1.1 `src/labels.ts`: de and en tables (mode names, time units, setting words); select by `COOKIDOO_LOCALE`, German fallback with a startup warning; move v1's symbol words and warnings onto it
- [x] 1.2 Check the editor's mixed-time label once (e.g. 90 s) and fix the time formatter
- [x] 1.3 `src/modes.ts`: the seven modes per design D1 (ranges, `data` mapping, label template; steaming accessory defaults to varoma; editor time limits per mode; mode times may be fractional, e.g. Turbo 0.5 s, so the whole-seconds rule stays for manual settings only)
- [x] 1.4 `buildSteps`: mode parts and chip `text`; one-action warning counts modes
- [x] 1.5 `stepToParts`: decode known `MODE` annotations and chip text back into parts
- [x] 1.6 Tests: each mode's label and `data` match the captured examples (references §9), each range and time-limit rejection, unknown mode, chip text, round trip, English table
- [x] 1.7 Device rules per design D7 in the builder and tools (browning/steaming need TM7 only, manual Varoma only without TM7 with the TM6/TM5 encoding, Varoma counts as heat, manual max 99 min); tests for each scenario

## 2. Image
- [x] 2.1 Verify the signed upload flow with a throwaway recipe and a local file; record request/response shapes in references
- [x] 2.2 `cookidoo.ts`: `uploadImage(bytes)` with stage-named errors; add `image` and `isImageOwnedByUser` to `PatchFields`/`toPatchBody`; tests with mocked fetch
- [x] 2.3 Tools: optional `image` (https URL, base64 or a `find_image` result); safe download per design D4b; failure after create becomes a warning
- [x] 2.4 `find_image(query, allow_nc?)` via Openverse (CC0/PDM/BY/BY-SA, NC only with allow_nc); tests with mocked fetch
- [x] 2.5 Square crop with `sharp` before every upload; credit line appended to hints for licenses that need it; tests

## 2a. Delete
- [x] 2a.1 `cookidoo.ts`: allow DELETE in the private request only for `deleteRecipe(id)`; replace the v1 "no delete" test with one that only `deleteRecipe` sends DELETE
- [x] 2a.2 `delete_recipe(id, confirm_name)` tool with `destructiveHint`; tests: match deletes, mismatch deletes nothing and shows the real name

## 3. Tools and docs
- [x] 3.1 Zod schemas and tool descriptions for modes, chip text, image, find_image, delete_recipe; update the tool-set test from four to six tools; read `COOKIDOO_LOCALE` once in config and pass the label table to the builder
- [x] 3.2 README: modes, image, image search, languages, delete; update limitations, roadmap and the security model ("No delete tool" becomes delete with name confirmation)

## 4. Investigation and conditional work
- [x] 4.1 Slow Cooking / TM7-only modes: time-boxed search for a verified annotation name; report, ship nothing unverified
- [x] 4.2 Token cache in Vercel KV only if Cloudflare blocks logins (check logs); otherwise close as not needed

## 5. End to end
- [x] 5.1 From Claude: create a recipe using every mode, a short chip text and an image; check on cookidoo.de
- [x] 5.2 On the TM7: each mode starts with the right values; chips weigh correctly
- [x] 5.3 Bump `package.json` to 1.0.0 (the MCP server reports this version) and deploy

## 6. Refactor and bug check
- [x] 6.1 Refactor: simplify the code touched by this change and v1 (duplicate helpers, long functions in tools.ts and recipe-builder.ts, naming); behaviour unchanged, all tests green
- [x] 6.2 Verify the change against its specs (`openspec-verify-change`)
- [x] 6.3 Open the PR and run the full review (`base:review-mr`), then fix the findings (`base:resolve-review`)
