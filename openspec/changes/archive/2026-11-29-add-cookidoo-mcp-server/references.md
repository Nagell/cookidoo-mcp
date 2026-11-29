# References and findings (as of 2026-11-29)

Everything learned so far, with sources. Items marked **verified** were observed directly in the user's logged-in Cookidoo web session; everything else comes from third-party sources and must be confirmed. **Check each project's license before copying code; credit used projects in the README.**

## 1. Reference implementations (where to look up auth constants, endpoints, headers)

| Project | What it is | Why it matters | Link |
|---|---|---|---|
| `cookidoo-api` (Python, miaucl) | Unofficial async Python client, reconstructed from the **Cookidoo Android app** traffic | Login + token refresh constants live in `cookidoo_api/const.py` (e.g. `API_ENDPOINT`, `COOKIDOO_CLIENT_ID`, `DEFAULT_TOKEN_HEADERS`, `AUTHORIZATION_HEADER`, `CUSTOM_RECIPE_PATH`, `ADD_CUSTOM_RECIPE_PATH`) and logic in `cookidoo_api/cookidoo.py` (`login()`, `refresh_token()`). Its PyPI page says the raw intercepted Android requests are in `docs/raw-api-requests` in the repo: the best primary source for the app auth flow. | https://github.com/miaucl/cookidoo-api · https://pypi.org/project/cookidoo-api/ · readable source mirror: https://sources.debian.org/src/cookidoo-api/ |
| Fork of the above | Same library, other maintainer | Cross-check if miaucl repo is unavailable | https://github.com/dotlambda/cookidoo-api |
| `@recode-software/cookidoo-api` (TypeScript) | Unofficial TS client for the **created-recipes** API: auth, CRUD, typed `MODE`/`INGREDIENT` annotation builders, refresh on 401 | Closest to our stack. Claims annotations "render natively on TM7/TM6" and documents the **MODE** annotation format we have not captured. States the Python lib's `add_custom_recipe_from` uses a wrong URL and that `cookidoo.{cc}/created-recipes/public/recipes/{lang}/{id}` is the correct form. | https://socket.dev/npm/package/@recode-software/cookidoo-api (find repo link there / on npmjs.com) |
| MCP server: "TM7-optimized custom recipes" | Python MCP server (local stdio, Claude Desktop config) that reads recipes and creates TM7 custom recipes with guided-cooking annotations, quality scoring, rollback on failure; tools `upload_custom_recipe`, `list_my_custom_recipes`, `validate_recipe_quality` | Reference for annotation families and validation ideas; do not reuse auth handling blindly | https://glama.ai/mcp/servers/i9r573w79p |
| MCP server: full Cookidoo toolset | MCP server with `create_custom_recipe` (from scratch), `update_custom_recipe`, calendar, shopping list, collections | Reference for create-from-scratch flow | https://glama.ai/mcp/servers/cc13myr7o1 |
| OpenClaw skill `cookidoo-thermomix` | CLI wrapper around the Python lib | Shows country/language option handling | https://clawhub.ai/simonfunk/cookidoo-thermomix |

From the `@recode-software/cookidoo-api` README (via socket.dev, unverified by us; license **MIT**; no repo URL in README, credits miaucl/cookidoo-api):
- Auth: OAuth2 **password grant**, lazy on first call, caches access+refresh token, refreshes once on 401. Default base URL **`https://{country}.tmmobile.vorwerk-digital.com`** (the app API host, different from `cookidoo.de`). Token endpoint and client id are not in the README → take them from the Python lib.
- `MODE` annotation builders (all take `offset`, `length`):
  - `manual`: time, speed — marked unsupported on custom recipes
  - `browning` (Anbraten): time, temperature ∈ {140,145,150,155,160}
  - `blend` (Pürieren): time, speed ∈ {6,6.5,7,7.5,8}
  - `steaming` (Dampfgaren): time, speed; Varoma, no temperature field
  - `warmUp` (Erwärmen): temperature (example 70), speed ∈ {soft,1,2}
  - `turbo`: time, pulseCount
  - `dough` (Teig kneten): time
  - `riceCooker` (Reis kochen): no parameters
- `INGREDIENT` builders: `simple` (description) and `structured` (adds amount, unit); a nested `VOLUME` annotation exists but its shape is not documented.
- `TTS` is not mentioned in that README (we verified TTS ourselves on the website).
- Raw JSON shapes are not in the README → read the package source (npm tarball) or capture once in the web editor.

Notes from these sources (unverified by us):
- The Python lib documents **bot detection / captcha** that can block login. (PyPI page, older versions.)
- Its roadmap listed "Edit custom recipes" and "Create blank custom recipes" as not yet done in some versions; check the current version before relying on it for writes. The TS lib and the second MCP server claim to support create/update.
- Created Recipes quota: Vorwerk support says up to 100 with subscription (10 without). The web UI showed a counter "1 / 300" for this account (**verified UI text**), so the limit may have changed.

## 2. Verified in the Cookidoo web session (cookie auth, not app token)

- Create: `POST https://cookidoo.de/created-recipes/de-DE`, body `{"recipeName":"…"}`. Sent by the page with `fetch`.
- Update: `PATCH https://cookidoo.de/created-recipes/de-DE/<id>`, JSON body. The web editor sends it with **XMLHttpRequest**, and only when something changed, after clicking "Bestätigen".
- Fields accepted in PATCH: `ingredients`, `instructions`, `tools` (TM7). PATCH response returns the rich shape incl. annotations.
- `GET …/<id>` with `Accept: application/json` returns a flattened shape (`recipeIngredient`, `recipeInstructions` as strings, `tool`), no annotations.
- Annotation formats (`INGREDIENT`, `TTS`), reverse = `direction:"CCW"`, label char U+E003, temperature object `{value:"120",unit:"C"}`, time in seconds, speed as string: see design.md and `fixtures/fava-patch-body.json`.
- Editor value sets: temperatures 37–120 (5° steps + 98), 140–160, Varoma; speeds soft, 0.5–10; speeds > 6 disabled at 120 °C; modes Teig kneten, Anbraten, Turbo, Dampfgaren, Pürieren, Erwärmen, Reis kochen.
- The page contains a hidden message "Submission failed, the content has not passed text moderation", so **recipe text is moderated** server-side. Surface such errors clearly.
- Image upload in the editor uses a Cloudinary widget (`cloudinary-widget-*.js` loaded, `https://api-eu.cloudinary.com/` referenced).
- Editor bundle with the client-side logic: `https://patternlib-all.prod.external.eu-tm-prod.vorwerk-digital.com/pl-customer-recipes-<version>.js` (useful to look up field names such as `recipeYield`).
- Test recipes in the account: "Fava" (old, plain text) and "Fava – Begleitet" (id `01M8J26MRMY14YP4G05D60F9SB`, written via PATCH).
- Fallback approach that already works: run the same `fetch` calls from a logged-in cookidoo.de tab (e.g. Claude in Chrome). Only works while the user's computer and Chrome are on.

## 3. Claude custom connectors (OAuth)

- Docs: https://claude.com/docs/connectors/building and https://claude.com/docs/connectors/building/authentication
- Help article: https://support.claude.com/en/articles/11503834 (DCR supported; custom client id/secret possible for non-DCR servers; callback `https://claude.ai/api/mcp/auth_callback`, also allowlist `https://claude.com/api/mcp/auth_callback`; OAuth client name "Claude").
- Supported auth spec revisions per docs: 2025-03-26, 2025-06-18, 2025-11-25; PKCE S256; token refresh supported. MCP auth spec: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- Known pitfalls reported by others (useful when debugging): https://github.com/anthropics/claude-ai-mcp/issues (e.g. #215 token exchange never called, #227 working metadata example with `token_endpoint_auth_methods_supported: ["none"]`, #402 Desktop assumes OAuth + DCR for custom connectors).

## 4. Hosting

- Vercel Hobby is for personal, non-commercial use; projects get paused for exceeding usage limits or commercial use, not for inactivity. https://vercel.com/kb/guide/why-is-my-account-deployment-blocked
- Avoid storage services that pause inactive free projects (e.g. Supabase free tier).

## 5. Thermomix facts used for validation

- TM7 bowl max 2.2 l (Vorwerk FAQ/manual); lid can only be opened up to speed 2; "Anbraten" up to 160 °C; kneading mode starts only below 60 °C.
- Own recipes with Guided Cooking work on TM6/TM7 (software ≥ 3.0), not TM5. Vorwerk support: https://support-switzerland.vorwerk.com/hc/en-us/articles/17902839474716

## 6. Task 0.1 findings (2026-11-29, read from source)

Sources: `miaucl/cookidoo-api` (Python, MIT, master pushed 2026-11-25; `cookidoo_api/const.py`, `cookidoo.py`, `well_known.py`, `raw_types.py`, `docs/raw-api-requests/*`) and `@recode-software/cookidoo-api` 0.2.0 (npm, MIT, repo now public: https://github.com/recode-software/cookidoo-api; `dist/auth.js`, `dist/client.js`, `dist/recipes.js`, `dist/builders/*`, README).

### Login (cross-checked; the two libraries differ)
- **Python (app-style, current):** OAuth2 **authorization code + PKCE S256**, public client, no secret.
  - OIDC discovery: `https://ciam.prod.cookidoo.vorwerk-digital.com/.well-known/openid-configuration` (gives `authorization_endpoint`, `token_endpoint`).
  - `client_id=mobile-android`, `redirect_uri=com.vorwerk.cookidoo://code-grant`, `scope="openid profile email offline offline_access"`, extra params `market=<country>`, `ui_locales=<language>`, `state`.
  - Flow: GET authorize (follow redirects, keep cookies) → login HTML → extract hidden `requestId` (regex on `<input name="requestId" value="…">`) → POST form `requestId, username, password` to `https://ciam.prod.cookidoo.vorwerk-digital.com/login-srv/login` without following redirects → follow `Location` hops (GET, cookies, CIAM origin only, max 10) until one starts with the app redirect URI → read `code` and check `state` → POST `token_endpoint` form `grant_type=authorization_code, code, redirect_uri, code_verifier, client_id`.
  - Refresh: POST `token_endpoint` form `grant_type=refresh_token, refresh_token, client_id`. **The refresh token rotates**; a refresh response may omit a new one (keep the old). Default `expires_in` 43200 s (12 h); refresh 300 s before expiry; one refresh at a time.
  - Login requests carry a **browser User-Agent** because the flow sits behind **Cloudflare** (bot-detection risk from Vercel stays real).
  - The old **password grant** (`POST https://<cc>.tmmobile.vorwerk-digital.com/ciam/auth/token`, `grant_type=password`, captured in `login-old`/`login.txt`) is no longer used by the library.
- **TS (website-style):** the same CIAM form (`requestId` + `login-srv/login`), but started from `https://cookidoo.<cc>/profile/<lang>/login` and authenticated by **cookies** (`_oauth2_proxy`, `v-authenticated`), no bearer token.
- Common ground: CIAM host, `login-srv/login`, `requestId` extraction. Decision for us: the Python app flow (bearer + refresh token), as D2 says.

### API host and endpoints
- Python now uses **`https://cookidoo.<country>`** with `Authorization: Bearer <access token>` (older captures used `https://<cc>.tmmobile.vorwerk-digital.com`). TS uses the same host with cookies.
- Paths (Python resolves them from `https://cookidoo.<cc>/<service>/.well-known/home` HAL rels `customer-recipes:recipe-create` / `customer-recipes:recipe-details`; current values):
  - **List:** `GET /created-recipes/<lang>` → `{"meta":{"recipeLimit":150,"recipeLimitThreshold":5},"items":[{recipeId, status, workStatus, modifiedAt, createdAt, recipeContent:{name,…}}]}` (captured). **The list endpoint exists.**
  - Create: `POST /created-recipes/<lang>` `{"recipeName": …}` → `{recipeId, …}`.
  - Read: `GET /created-recipes/<lang>/<id>` with **`Accept: application/vnd.vorwerk.customer-recipe.full+json`**. TS README: "Fetch a recipe (full view, with annotations)". So the rich shape with annotations is readable, unlike our `Accept: application/json` website GET.
  - Update: `PATCH /created-recipes/<lang>/<id>`, 200 or 204.
  - Image: `…/created-recipes/<lang>/image/signature` + Cloudinary upload (`vorwerk-users-gc`, preset `prod-customer-recipe-signed`).
- Rate limit seen: import (`POST` with `recipeUrl`) `x-ratelimit-limit: 10` per 60 s. TS README: PATCH is not rate-limited.

### PATCH payload fields (Python `UpdateCustomRecipeJSON`)
`name`, `image`, `isImageOwnedByUser`, `tools`, `yield {value, unitText}`, `prepTime`, `cookTime`, `totalTime` (seconds), `ingredients [{type:"INGREDIENT", text}]`, `instructions [{type:"STEP", text, annotations?}]`, `hints` (string, newline-joined), `workStatus`, `recipeMetadata {requiresAnnotationsCheck: bool}`. So **rename (`name`), times, yield and hints are known** without a capture.

### Annotations (cross-checked)
- `TTS` data: `time`, `speed`, `temperature {value: String, unit:"C"}`, `direction:"CCW"` only for reverse; identical in both libraries and in our fixture.
- `MODE`: `{type:"MODE", name, data, position}`; names `dough`, `blend`, `turbo`, `warm_up`, `rice_cooker`, `steaming` (data incl. `accessory:"Varoma"`, `direction:"CW"`), `browning` (`power`). TS README: `MODE` with `name:"manual"` renders struck-through and untappable; use `TTS` for plain time/temp/speed.
- `INGREDIENT`: `{description}`, optional `name`; TS also emits a nested `VOLUME` annotation (shape not documented).
- Python finds the annotation position with `str.index(slot)` (code points); TS takes caller offsets.

### Facts that touch our plan
- TS ships a **Polish** step parser (`N min/M°C/obr. X` → `TTS`), "verified against a live account": text under a `TTS` annotation does not have to be the German editor wording.
- TS README: **"`tools` is read-only.** The server populates it based on which TM generations support your step modes." This conflicts with our plan to PATCH `tools:["TM7"]`; the spike must read `tools` back.
- TS README: **Varoma via `TTS` carries no `temperature`**; the exact Varoma encoding on custom recipes is unverified.
- Python attaches the orphaned id to the error when PATCH fails after create (same as our spec).

## 7. Phase 0 spike results (2026-11-29)

Runs: local (home IP) 03:15 UTC; Vercel `iad1` 03:20 (cold, fresh login), 03:20 (warm, token reused), 03:20 (forced fresh login), 04:19 (cold, login only). Every login passed Cloudflare; every create, PATCH, GET and list returned 200. Results were identical locally and on Vercel.

| Variant | Sent | Stored |
|---|---|---|
| a | TTS over `3 Sek./Stufe 5` | unchanged |
| b | TTS over `3 sec/speed 5` | unchanged |
| c | TTS over `kurz zerkleinern` | unchanged |
| d | chip over `Zwiebeln`, description `2 Zwiebeln, halbiert` | unchanged |
| e | TTS `{time:1200, speed:"1"}` over `20 Min./Varoma/Stufe 1` | unchanged, but only a time/speed setting (no Varoma) |
| f | `prepTime` 600, `cookTime` 1200, `totalTime` 1800, `yield {4, portion}`, `hints` with a URL | unchanged |

- The full-view GET (`application/vnd.vorwerk.customer-recipe.full+json`) returns annotations; an `INGREDIENT` annotation's `description` comes back as `{"text": "…", "annotations": []}`.
- `tools:["TM7"]` sticks with the bearer token.
- New recipes get `yield {4, portion}` by default.
- `GET /created-recipes/de-DE` returns `meta.recipeLimit` 300 for this account.
- Not yet checked: rendering on the website and on the TM7 (task 5.3).

## 8. Label symbols in official recipes (2026-11-29, read logged-in by the user)

Official recipe r784904 ("Tomatensauce Tradizionale mit Fusillotti"):
- Step 6: `20 Min./120°C/\uE003/Stufe \uE002`: reverse U+E003 between temperature and "Stufe"; soft is "Stufe", a space, U+E002, no number.
- Step 5: `Slow Cooking \uE018/1 Std./98°C`: mode label with its own symbol (follow-up input for modes).

## 9. Editor capture and API probes (2026-11-29)

Source: test recipe "COOKIDOO Capture" (01M8MB4S19KVM19CN44Y6EMQYH) filled in the web editor by the user, read back via the full view; 22 editor screenshots; one PATCH per variant against "COOKIDOO Probe" (01M8MCHSZ7MNN2F9A5Y8WGR0JN).

### Modes as the editor stores them (`{type:"MODE", name, data, position}`, label = mode name + symbol)
| Editor | `name` | label | `data` | editor values |
|---|---|---|---|---|
| Teig kneten | `dough` | `Teig kneten \uE001/2 Min.` | `{time}` | minutes + seconds |
| Turbo | `turbo` | `Turbo \uE00B/2 Sek.` | `{time, pulseCount?}` | time 0.5/1/2 s (API rejects 3, 4, 5); pulses 1–9 |
| Anbraten | `browning` | `Anbraten \uE026` | `{time, temperature:{value,unit}, power}` | 140–160 °C in 5° steps (130 rejected); `power` required: `Gentle` (Leicht) or `Intense` (Intensiv); other values rejected |
| Dampfgaren | `steaming` | `Dampfgaren \uE008/12 Min.` | `{time, direction:"CW"/"CCW", speed, accessory:"Varoma"}` | speed soft, 0.5–5; Linkslauf/Normal; accessory im Varoma / im Gareinsatz / in beidem (API value seen only for Varoma; others still to capture) |
| Pürieren | `blend` | `Pürieren \uE01E/30 Sek.` | `{time, speed}` | speed 6–8 in 0.5 steps (API also accepted 5 and 10) |
| Erwärmen | `warm_up` | `Erwärmen \uE019/70°C` | `{temperature, speed}` | 37–90 °C; speed soft, 1, 2 (API also accepted 3) |
| Reis kochen | `rice_cooker` | `Reis kochen \uE00D` | none (no `data` key) | — |
- Slow Cooking (`Slow Cooking \uE018/1 Std./98°C` in official r784904) is **not offered** in the created-recipe editor, and official recipes expose only display text, so its annotation name is unknown. The API accepts **any** unknown mode name (`magic`, `slow_cooking`, `sous_vide`…) without validation, so acceptance proves nothing.

### Manual settings (TTS)
- Editor temperatures: AUS, 37, 40–120 in 5° steps, 98. API rejects 125, 130, 135, 140, 160 and "Varoma" as TTS temperature.
- Speeds: soft, 0.5–10 in 0.5 steps (API rejects 2.3). With **any** temperature set the editor greys out 6.5–10 (seen at 37 °C and 120 °C); with AUS all speeds are allowed. The API accepts 120 °C/speed 7.
- Server-side, `tools` becomes `["TM7","TM6"]` when modes are used and `["TM6"]` when not sent; the editor's device dialog offers TM7, TM6, TM5.

### Other editor facts
- Ingredient chip edit has two fields: "Zutat im Rezeptschritt" (text in the step) and "Zutat in der Zutatenliste" (description), so free chip text is an editor feature (follow-up).
- No ingredient or step groups in the editor (only reorder and delete).
- Yield units offered: Flaschen, Tassen, Gläser, Gramm, Becher, Liter, Unzen, Portionen, Stücke, Scheiben (API `unitText` only verified for `portion`).
- Times dialog: Zubereitungszeit, Gesamtzeit (hours + minutes), Portionsgröße.
- Image upload (Cloudinary widget) could not be driven from the WSL browser; open.

### Yield units (from the editor bundle pl-customer-recipes-1.174.15, `recipeYieldTranslation`; `bottle` confirmed by a real save)
`bottle` Flasche, `cup` Tasse, `glass` Glas, `gram` Gramm, `jar` Becher, `litre` Liter, `ounce` Unze, `portion` Portion, `piece` Stück, `slice` Scheibe.

### Dampfgaren accessory (clicked in the editor, PATCH recorded)
`im Varoma` → `"Varoma"`, `im Gareinsatz` → `"SimmeringBasket"`, `in beidem` → `"VaromaAndSimmeringBasket"`.
