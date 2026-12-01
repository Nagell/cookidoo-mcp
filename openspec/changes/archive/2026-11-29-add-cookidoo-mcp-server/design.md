# Design: add-cookidoo-mcp-server

## Context

### What is already verified (2026-11-28, via the Cookidoo **website** in a logged-in browser session)

These calls were made with `fetch` from a page on `https://cookidoo.de`, authenticated by the browser's session cookies, **not** with an app token. The data format is verified; the app-token auth path is **not**.

- Create: `POST https://cookidoo.de/created-recipes/de-DE` with JSON `{"recipeName":"…"}` → 200, page then redirects to `/created-recipes/de-DE/<ID>/edit`.
- Read (website): `GET https://cookidoo.de/created-recipes/de-DE/<ID>` with `Accept: application/json` returns a **flattened** shape without annotations:
  ```json
  {"recipeId":"01M8…","status":"ACTIVE","workStatus":"PRIVATE",
   "recipeContent":{"name":"…","image":"<url>",
     "recipeIngredient":["300 g Linsen", "…"],
     "recipeInstructions":["2 Zwiebeln, halbiert in den Mixtopf geben und 3 Sek./Stufe 5 zerkleinern. …"],
     "tool":["TM7"],"recipeYield":{"value":4,"unitText":"portion"}}}
  ```
- The **PATCH response** returns the rich shape (`ingredients: [{type,text}]`, `instructions: [{type,text,annotations}]`, `tools`). So with the website API, annotations can only be seen in PATCH responses, not via GET. The reference libraries read with `Accept: application/vnd.vorwerk.customer-recipe.full+json`, which per the TS library returns annotations (references §6); the spike confirms this. `update_recipe` still sends ingredients and steps together.
- Fixture: `fixtures/fava-patch-body.json` is the exact body that was PATCHed for the test recipe "Fava – Begleitet" (id `01M8J26MRMY14YP4G05D60F9SB`) and rendered correctly on the website. Use it as the golden test for the recipe builder.
- Update: `PATCH https://cookidoo.de/created-recipes/de-DE/<ID>`, headers `Content-Type: application/json`, `Accept: application/json`, body with any of:
  - `ingredients`: `[{"type":"INGREDIENT","text":"2 Zwiebeln, halbiert"}]`
  - `instructions`: `[{"type":"STEP","text":"…","annotations":[…]}]`
  - `tools`: `["TM7"]` (default after creation is `TM6`; always set `TM7`)
- Annotation shapes (offset/length are UTF-16 code units into the step `text`):
  - Ingredient chip: `{"type":"INGREDIENT","data":{"description":"2 Zwiebeln, halbiert"},"position":{"offset":21,"length":20}}`
  - Setting ("TTS" = time/temperature/speed): `{"type":"TTS","data":{"time":180,"speed":"1","direction":"CCW","temperature":{"value":"120","unit":"C"}},"position":{"offset":46,"length":22}}`
    - `time` in seconds (number); `speed` as string (`"soft"`, `"0.5"` … `"10"`); `direction:"CCW"` only for reverse; `temperature` omitted when off.
    - Display text conventions written by the web editor: `3 Sek./Stufe 5`, `5 Min./120°C/Stufe 1`, reverse shown with private-use char **U+E003**: `3 Min./120°C//Stufe 1`.
- Values offered by the web editor UI: temperatures 37–120 °C (5° steps plus 98), 140–160 °C (5° steps), "Varoma"; speeds soft, 0.5–10 in 0.5 steps; with 120 °C the UI disables speeds above 6 (not yet checked for Varoma and 140–160 °C). Modes listed in the editor: Teig kneten, Anbraten, Turbo, Dampfgaren, Pürieren, Erwärmen, Reis kochen.
- A recipe written this way renders with bold ingredient chips and settings on the website; on-device behaviour on the TM7 is **not yet confirmed**.

### What is NOT yet known (must be captured before or during implementation)

1. **App-style login**: now read from source (references §6: authorization code + PKCE, `mobile-android`, CIAM host, browser User-Agent behind Cloudflare). Still unverified: whether it works from Vercel. Reference implementations (check licenses before copying any code; attribute in README):
   - Python `cookidoo-api` (github.com/miaucl/cookidoo-api, PyPI `cookidoo-api`), reconstructed from the Android app's traffic. See `cookidoo_api/const.py` and `cookidoo.py` (`login`, `refresh_token`).
   - TypeScript `@recode-software/cookidoo-api` (npm), claims to cover created-recipes CRUD with MODE/INGREDIENT annotations and token refresh.
   Whether the `created-recipes` endpoints accept `Authorization: Bearer <app token>` on `cookidoo.de` (or need a different host/path) is to be confirmed in the spike.
2. **Mode annotation** format (e.g. Teig kneten, Anbraten, Dampfgaren). The TS library mentions a `MODE` annotation type; confirm by capturing one save in the web editor. Input for the follow-up change, not v1.
3. **Image upload** (the web editor uses a Cloudinary widget; `api-eu.cloudinary.com` appears in the page), **prep/total time**, **yield**, **hints/notes** field names. Input for the follow-up changes, not v1.
4. ~~List endpoint~~ resolved: `GET /created-recipes/<lang>` (references §6). Field names for times, yield and hints are also known from source; the spike PATCHes each once.
5. **Groups/sections**: the `type` fields (`INGREDIENT`, `STEP`) suggest more types, probably for sections. Create one group in the editor and capture it (follow-up input).
6. **Speed limit at high heat** for Varoma and 140–160 °C (verified only for 120 °C).
7. ~~Caller text under annotations~~ resolved by the spike (references §7): TTS text in editor wording, English and free text, and chip text different from `description`, are all stored unchanged.
8. ~~Varoma, `tools`, URL in hints~~ resolved by the spike: TTS without temperature is stored as a plain time/speed setting (no Varoma), so v1 rejects Varoma; `tools:["TM7"]` sticks with the bearer token; a URL in `hints` passes moderation.

Capturing method for 2–4 (done by a human-supervised browser session, not by the server): in a logged-in Cookidoo tab, wrap `XMLHttpRequest.prototype.send` to append `{method,url,body}` to `sessionStorage`, perform the action once in the editor, read the log. The editor saves via XHR `PATCH`, not `fetch`.

## Goals / Non-Goals

Goals: minimal, readable code (~600–900 lines), no database, works from Claude Desktop / web / mobile via a custom connector, safe defaults, easy self-hosting.

Non-goals: generic Cookidoo SDK, multi-account hosting, recipe parsing from free text on the server.

## Decisions

### D1. Runtime and stack
- **TypeScript on Vercel Functions (Node.js runtime)**. Not Edge: we need Node crypto and predictable fetch behaviour.
- **Hono** as a thin router (or plain Vercel route handlers if simpler). **Not NestJS**: DI/modules add cold-start weight and ceremony for ~6 endpoints.
- Functions pinned to region **`fra1`** (Frankfurt) in `vercel.json`, close to Cookidoo's EU login and API.
- `@modelcontextprotocol/sdk` with the **Streamable HTTP** server transport, stateless mode (no session affinity needed).
- `zod` for tool input schemas, `jose` for JWS/JWE.
- Alternative considered: Nitro (Nuxt's server). Viable; Hono chosen for smallest surface.

### D2. Cookidoo auth and token cache
- **Own thin client** (`cookidoo.ts`, roughly 150–200 lines). `@recode-software/cookidoo-api` is not a dependency because: no TTS support documented, no source repository, credentials would pass through unaudited code; used as reference only (MIT, credited). Small MIT-licensed parts may be vendored verbatim with a source comment in the code and credit in the README.
- Cross-check the app-login constants (token endpoint, client id, grant type, headers, host) against **both** the Python `cookidoo-api` (incl. its raw Android captures) and the TS package, not just one.
- Log in with `COOKIDOO_EMAIL` / `COOKIDOO_PASSWORD` using the app-style flow (references §6): OIDC discovery on `ciam.prod.cookidoo.vorwerk-digital.com` → authorize with PKCE (`client_id=mobile-android`, `redirect_uri=com.vorwerk.cookidoo://code-grant`) → scrape `requestId` → POST credentials to `login-srv/login` → follow redirects on the CIAM origin only until the app redirect URI → exchange the code. Login requests carry a browser User-Agent (Cloudflare). Node `fetch` with `redirect: "manual"` and a minimal cookie jar for the CIAM hops.
- API calls go to `https://cookidoo.<country>` with `Authorization: Bearer <access token>`; reads use `Accept: application/vnd.vorwerk.customer-recipe.full+json`.
- Keep `{accessToken, refreshToken, expiresAt}` in a **module-level variable** (survives while the function instance is warm).
- On 401 or near expiry: refresh once; if that fails, full login once; then fail with a clear error.
- The refresh token rotates. Only one refresh runs per instance at a time (a shared in-flight promise); a response without a new refresh token keeps the old one. Each Vercel instance logs in on its own and holds its own session, so instances never share a refresh token; the cost is one full login per cold instance, which the spike measures.
- No persistent storage in v1. If the spike shows bot detection on repeated logins, add a tiny persistent cache (Vercel-native KV/Edge Config/Blob) in a follow-up change. Do **not** use Supabase (free projects pause on inactivity).
- Country/locale from env: `COOKIDOO_COUNTRY=de`, `COOKIDOO_LOCALE=de-DE`; used only to build the host (`https://cookidoo.<country>`) and path. No locale-specific text is generated.

### D3. Tool design (MCP)
- Claude sends **structured** steps and writes **all** text; the server joins the parts, attaches annotations and computes offsets. Claude never sends raw offsets. The server generates no labels.
  ```ts
  type StepPart =
    | { text: string }
    | { ingredient: string }                       // must equal one ingredients[] entry; covered text = that line
    | { setting: { time_s: number; temp?: number; speed: Speed; reverse?: boolean; text: string } };
    // a `mode` variant is added in the follow-up change; nothing here may assume it can't exist
  interface Step { parts: StepPart[] }
  ```
- Label symbols (verified in official recipe r784904, step 6: `20 Min./120°C/\uE003/Stufe \uE002`): before positions are computed, the server normalises the setting text.
  - `reverse: true`: U+E003 already present → unchanged; the word "Linkslauf" → replaced by U+E003; `//` → `/\uE003/`; else `\uE003/` inserted before "Stufe"; else `/\uE003` appended.
  - `speed: "soft"`: U+E002 already present → unchanged; "Stufe" plus a following number, "soft" or "sanft…" → `Stufe \uE002`; else `/Stufe \uE002` appended.
  - English words are handled the same way: "reverse" → U+E003, "speed soft" → `speed \uE002`.
  - The fields drive the machine, the words only label it: a label that says reverse or soft without `reverse: true` / `speed: "soft"` returns a warning.
  - Claude can therefore write readable text ("15 Min./100°C/Linkslauf/Stufe 1") or leave the symbol out; the tool description says so.
  - Modes later use their own symbols, e.g. `Slow Cooking \uE018/1 Std./98°C` (r784904, step 5); input for the follow-up change.
- Validation (reject with actionable error messages, before any API call): unknown ingredient reference; empty or missing setting `text`; temperature not in the allowed set; Varoma (not supported until the steaming mode); speed not allowed; speed > 6 whenever a temperature is set (basis: the web editor greys out 6.5–10 with any temperature, e.g. 37 °C and 120 °C); 140–160 °C rejected in manual settings (API 400; Anbraten mode only); time ≤ 0; empty steps.
- Reading: the full view returns an `INGREDIENT` annotation's `description` as `{text, annotations}`; the client normalises it to the string.
- Warning (not an error): a setting `text` that lacks the speed value (skipped for `soft`), the temperature number (skipped when unset), or the time as total seconds or whole minutes plus remaining seconds. Locale-neutral: digits only, with `.` and `,` treated as equal (`0.5` matches `0,5`).
- `create_recipe` = POST create → PATCH content (`ingredients`, `instructions`, `tools:["TM7"]`) → GET to verify → return `{id, url, warnings}`. Any failure after the POST returns the created id and URL (we do not delete). No dedupe logic.
- Optional metadata on `create_recipe` and `update_recipe`: `prep_time_s`, `total_time_s` (sent as `prepTime`, `cookTime` = total − prep, `totalTime`, seconds; prep ≤ total), `yield {value, unit}` (→ `{value, unitText}`, value a positive integer), `hints: string[]` (joined with newlines; source and image credit go here; if the spike shows URLs are rejected by moderation, the description says to write sources without links).
- `update_recipe(id, …)`: `ingredients` and `steps` must be sent together (chips are validated against the ingredients sent); `tools`, times, yield and hints may be sent alone; no `name`. PATCH → GET → return.
- `get_recipe(id)` read-only, returns decoded annotations from the full view; `list_recipes()` read-only, returns id, name, modified date, URL and the recipe limit.
- Tool descriptions carry: one setting per action; chips must match an ingredient line exactly; reverse for stirring without chopping; the de-DE label convention as an example (`3 Sek./Stufe 5`, `5 Min./120°C/Stufe 1`, reverse with U+E003); do not retry `create_recipe` after an error, use `update_recipe` with the returned id, and after a timeout call `list_recipes` first; put source and image credit into `hints`; for dishes with several parts, disambiguate repeated ingredients (`100 g Butter, für den Teig`) and name the part in the step text (`Für die Glasur: …`).

### D4. Connector auth (OAuth 2.1, stateless)
Claude custom connectors: support Dynamic Client Registration, PKCE S256, auth spec revisions 2025-03-26 / 2025-06-18 / 2025-11-25, callback `https://claude.ai/api/mcp/auth_callback` (also accept `https://claude.com/api/mcp/auth_callback`). Re-check current docs at implementation time: https://claude.com/docs/connectors/building and https://support.claude.com/en/articles/11503834.

Endpoints in the same deployment:
- `GET /.well-known/oauth-protected-resource` (points to this server as authorization server; resource = `<BASE_URL>/mcp`)
- `GET /.well-known/oauth-authorization-server`
- `POST /register` (DCR): accept only redirect URIs from an allowlist (`claude.ai` / `claude.com` callbacks, plus `http://localhost:*` / `127.0.0.1` loopback for local testing). Return a **stateless client_id** = signed JWS of `{redirect_uris, client_name, iat}`. Public client (`token_endpoint_auth_method: none`).
- `GET /authorize`: validate client_id signature, redirect_uri ∈ client's list, PKCE S256 present. Store the pending request in a signed+encrypted, short-lived cookie or `state` blob, then redirect to **Google** OIDC (`openid email`).
- `GET /google/callback`: exchange code with Google, verify ID token (issuer, audience, `email_verified`), check `email` ∈ `ALLOWED_EMAILS` (comma-separated, case-insensitive). On success issue an **authorization code** = JWE `{client_id, redirect_uri, code_challenge, email, exp: 60s}` and redirect to Claude's callback with `code` and original `state`.
- `POST /token`:
  - `authorization_code`: decrypt code, check expiry, client_id, redirect_uri, PKCE verifier → issue access token (JWS, 1 h, `aud` = resource, `sub` = email) and refresh token (JWE, 30 days).
  - `refresh_token`: decrypt, check expiry and that email is **still** in the allowlist → new access + refresh token.
- `/mcp`: require `Authorization: Bearer <access token>`; on missing/invalid respond `401` with `WWW-Authenticate: Bearer resource_metadata="<BASE_URL>/.well-known/oauth-protected-resource"`.
- Trade-offs of statelessness (accepted): codes are not strictly single-use (60 s window), refresh tokens cannot be individually revoked. **Revocation = rotate `AUTH_SECRET`** (invalidates everything) or remove the email from the allowlist (blocks refresh, access dies within 1 h).
- Google OAuth client: type "Web application", consent screen "External", scopes `openid email` only. Redirect URI `<BASE_URL>/google/callback`.

### D5. Abuse limits
- No delete tool. Read tools only touch Created Recipes.
- Best-effort in-memory rate limit per token subject (e.g. 20 tool calls / 10 min); not distributed, acceptable for personal use.
- Log tool name, recipe id, status; never log tokens, passwords, request bodies with credentials.

### D6. Configuration
`.env.example`:
```
PUBLIC_BASE_URL=https://<project>.vercel.app
COOKIDOO_EMAIL=
COOKIDOO_PASSWORD=
COOKIDOO_COUNTRY=de
COOKIDOO_LOCALE=de-DE
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
ALLOWED_EMAILS=you@gmail.com,partner@gmail.com
AUTH_SECRET=   # 32+ random bytes, base64; used for JWS/JWE
```

### D7. Repo layout
```
api/ or src/
  index.ts            # Hono app, routes
  mcp.ts              # MCP server + tools
  recipe-builder.ts   # parts → text + annotations, validation, warnings
  cookidoo.ts         # auth + API client
  oauth/              # metadata, register, authorize, google callback, token
  crypto.ts           # jose helpers
test/                 # unit tests for recipe-builder and oauth
README.md  LICENSE (MIT)  .env.example  vercel.json
```

## Risks

- **Bot detection / blocking from Vercel IPs** → Phase 0 spike decides go/no-go. Fallback: run the same server on a home machine or a small VPS, or keep the browser-session approach.
- **API changes by Vorwerk** → isolate all endpoint knowledge in `cookidoo.ts`; README states "unofficial, may break".
- **Terms of service** → personal use on own account only; disclaimer in README; no scraping, no bulk operations.
- **Claude connector OAuth quirks** (several open issues report token exchange or post-auth requests failing) → test end-to-end in Claude Desktop early (Phase 2), keep metadata strictly spec-compliant.
- **Credentials on Vercel** → only in encrypted env vars; never echoed; README explains rotation.
- **Cloudflare in front of the login** → login requests need a browser User-Agent; if Vorwerk tightens this, login breaks first. README lists it as a known weak spot; the spike counts logins that pass.
- ~~Cookidoo rejects caller text under TTS annotations~~ → the spike showed all variants are stored unchanged; no de-DE label fallback.

## Open Questions

1. Exact app login flow and whether `created-recipes` accepts the app bearer token on `cookidoo.de` (Phase 0).
2. ~~Caller text, Varoma, `tools`, URLs in hints, full-view annotations~~ resolved by the spike (references §7).
3. ~~Fresh logins from Vercel~~ passed in all spike runs (cold, warm, forced fresh); keep watching in production.
4. Whether the speed limit at high heat also applies to Varoma and 140–160 °C (capture).
5. Mode, image and group formats (capture; input for follow-up changes).
6. Whether TM7 on-device guided cooking honours all annotations written by API (manual check after first real recipe).
