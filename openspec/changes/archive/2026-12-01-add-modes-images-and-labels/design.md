# Design: add-modes-images-and-labels

## Context

All formats come from the v1 change's `references.md`: §6 (library source, image endpoints), §8 (symbols), §9 (editor capture and API probes). The API validates TTS values and some mode data (browning power, turbo time), but accepts any mode name and some values the editor does not offer. The editor is the stricter, user-visible contract, so the server enforces the editor's ranges.

## Decisions

### D1. Mode table (single source of truth)
One table in `src/modes.ts`, one entry per mode: editor name per language, symbol, allowed values, how input maps to `data`, and the label template.

| `name` | de label | symbol | input → `data` | allowed (editor) | time limit (editor) |
|---|---|---|---|---|---|
| `dough` | `Teig kneten /{time}` | U+E001 | `time_s` → `time` | time > 0 | ≤ 20 min |
| `turbo` | `Turbo /{time}` | U+E00B | `time_s`, `pulses?` → `time`, `pulseCount` | time 0.5/1/2 s; pulses 1–9 | fixed list |
| `browning` | `Anbraten ` | U+E026 | `time_s`, `temp`, `power` → `time`, `temperature{value,unit:"C"}`, `power` | 140–160 step 5; power gentle→`Gentle`, intense→`Intense` (required) | ≤ 30 min |
| `steaming` | `Dampfgaren /{time}` | U+E008 | `time_s`, `speed`, `reverse?`, `accessory` → `time`, `speed`, `direction` CW/CCW, `accessory` | speed soft, 0.5–5; accessory varoma→`Varoma`, basket→`SimmeringBasket`, both→`VaromaAndSimmeringBasket` | ≤ 99 min |
| `blend` | `Pürieren /{time}` | U+E01E | `time_s`, `speed` → `time`, `speed` | speed 6–8 step 0.5 | 10 s – 5 min |
| `warm_up` | `Erwärmen /{temp}` | U+E019 | `temp`, `speed` → `temperature`, `speed` | 37, 40–90 step 5; speed soft/1/2 | no time |
| `rice_cooker` | `Reis kochen ` | U+E00D | none → no `data` key | — | no time |

- Time formatting follows the editor (verified 2026-11-29 by saving in the web editor and reading the PATCH): `2 Min.`, `30 Sek.`, `1 Min. 30 Sek.` (90 s), `75 Min.` (no hours: the editor never writes `Std.`), Turbo `0.5 Sek.` with a decimal point. Turbo's pulse count is stored as `pulseCount` and does not appear in the label (`Turbo \uE00B/0.5 Sek.` for 3 pulses).
- Labels follow the captured editor output exactly (e.g. `Anbraten ` carries no time/temperature).

- Time limits come from the editor (`editor-inventory.md`); a time outside them is rejected before any API call. Manual settings (v1 code in `recipe-builder.ts`) gain the editor's 99 min maximum.

### D7. Device rules
Source: `editor-inventory.md` (TM6/TM5 section). The tool schema already has `tools: ("TM7"|"TM6"|"TM5")[]`, default `["TM7"]` (branch `fix/yield-decimals-and-devices`).
- A value is allowed only if every selected device offers it (our rule; the editor's behaviour for mixed selections was not captured).
- TM6 and TM5 hide `browning` and `steaming`; these modes need `tools` without TM6/TM5.
- No device offers 140–160 °C as a manual setting (only through browning).
- Manual Varoma exists on TM6/TM5 but not on TM7: allowed only when `tools` has no TM7. Sent as TTS `temperature: {value: "varoma", unit: "C"}` when TM6 is selected, `{value: "varoma"}` (no unit) for TM5 only, as the editor writes it. Varoma counts as heat, so speeds above 6 are rejected.
- Evidence (`editor-inventory-raw.md`): TM6 encoding saved and read back (lines 266, 280, 283); TM5 encoding written by the editor when the recipe was switched to TM5, not from a fresh pick (lines 349, 388, 391). TM7 offering no manual Varoma is the owner's screenshot (2026-11-29 20:25:09); rejecting it is our rule, because the API's behaviour for it was never tested.

### D2. Label language table
`src/labels.ts` holds per-language strings captured from the web editor (German as verified; English by switching the editor language at the bottom of the page and saving each mode once): mode names, time units (`Min.`/`Sek.` vs `min`/`sec`; the editor writes no hours), and the setting words used by v1's symbol fill-in and warnings (`Stufe`/`speed`, `Linkslauf`/`reverse`, `sanft`/`gentle`). Chosen once at startup from `COOKIDOO_LOCALE`. Both tables are verified from editor saves.

### D3. Step parts
`StepPart` gains `{ mode: ModeInput }`; the ingredient part gains optional `text`. `buildSteps` validates and formats via the table; `stepToParts` decodes `MODE` annotations of known names back into mode parts (unknown names are kept under `other_annotations`). The one-action-per-step warning counts modes as actions.

### D4. Image upload
Flow from `miaucl/cookidoo-api` (`upload_custom_recipe_image`): GET signature from `created-recipes/<lang>/image/signature`, POST multipart to `https://api-eu.cloudinary.com/v1_1/vorwerk-users-gc/image/upload` with `api_key`, `upload_preset=prod-customer-recipe-signed`, timestamp and signature, then PATCH `image` with the returned path and `isImageOwnedByUser: true`. Verify once with a throwaway recipe (script with a local file; the WSL browser cannot drive the Cloudinary widget). Input: https URL (fetched server-side, size and type checked) or base64. Upload failure after create becomes a warning, not an error.
- Verified live 2026-11-30 (`scripts/image-probe.ts`, recipe "COOKIDOO Image Probe" 01M8N79VQKDH5RNCN8VJST6QWY): the signature is a **POST** to `created-recipes/<lang>/image/signature` with `{timestamp, source: "uw"}` returning `{signature}` (not a GET); Cloudinary's form takes `api_key`, `timestamp`, `source: "uw"`, `upload_preset`, `file`, `signature` and returns `public_id` + `format`; a PNG came back as `prod/img/customer-recipe/<id>.jpg` (converted to JPEG). The read-back `image` is a CDN template, `https://ugc.assets.tmecosys.com/image/upload/{transformation}/prod/img/customer-recipe/<id>.jpg`; to send it back, strip it to the `prod/img/customer-recipe/…` path.

### D4b. Image search, square crop, attribution
- `find_image(query, allow_nc?)`: `GET https://api.openverse.org/v1/images/?q=<query>&license=cc0,pdm,by,by-sa[,by-nc,by-nc-sa]&page_size=5` (anonymous access, low rate limit is fine for personal use). Return url, license, license_url, creator, foreign_landing_url, title.
- `image` input accepts an https URL, base64, or a `find_image` result (`{url, license, creator, …}`); when the result carries a license needing credit, the credit line is added to the hints.
- Safe download: https only; resolve the host and refuse private, loopback and link-local addresses; no redirects to another host; 10 s timeout; stop reading past 10 MB; content type must be JPEG, PNG or WebP.
- Crop with `sharp`: centred square of the shorter side, JPEG quality 85, max 2000 px.

### D4a. Delete with confirmation
`delete_recipe(id, confirm_name)`: GET the recipe, compare `confirm_name` with its name exactly, then DELETE (endpoint verified when cleaning up the v1 spike recipes). Tool annotation `destructiveHint: true`; the description says to confirm with the user first. No bulk delete, no delete by name. Counts against the rate limit like every tool.

### D5. Slow Cooking and TM7-only modes
Not offered in the created-recipe editor; official recipes expose only display text. Time-boxed investigation (TS library source, app captures). Ship nothing unless a name is verified to render and run on the TM7.
- Result (2026-11-30): both reference libraries know exactly the seven editor modes (miaucl `ThermomixMode`: dough, browning, turbo, steaming, blend, warm_up, rice_cooker; the TS builders the same plus the struck-through `manual`); no Slow Cooking, sous-vide or other TM7-only name appears anywhere. Nothing verified, nothing shipped.

### D6. Token cache (conditional)
Only if logs show Cloudflare blocking logins: store tokens in Vercel KV keyed by account email, single refresh via KV lock. Otherwise skipped.
- Checked 2026-11-30 with `vercel logs` (the Vercel connector had no access to the team): no failed or blocked logins in the retained window (Hobby keeps about an hour), and production has worked end to end. Skipped; revisit if `stage "login-page"` or `"credentials"` errors appear.

## Alternatives rejected
- Claude writes mode labels: error-prone and unnecessary, since labels are fixed per mode.
- API ranges: they accept values the editor never offers; the TM7 behaviour for those is unknown.

## Risks
- The image flow may have changed since the library's version → the verification step comes first.
- Mode values outside the captured ones (e.g. dough maximum time) → keep checks to what was observed; extend when seen.
