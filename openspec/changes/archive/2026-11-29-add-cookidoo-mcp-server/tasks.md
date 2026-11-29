# Tasks: add-cookidoo-mcp-server

## 0. Spike: does app-style login work from Vercel? (go/no-go)
- [x] 0.1 Read `references.md`, then the login/refresh code and `docs/raw-api-requests` of `miaucl/cookidoo-api` (Python) and the TS client `@recode-software/cookidoo-api`; note token endpoint, client id, grant type, headers, host, token lifetimes, MODE annotation format; cross-check the login constants between both sources; record all licenses
- [x] 0.2 Scaffold minimal TS project (Hono or plain handler), deploy to Vercel with env vars `COOKIDOO_EMAIL`, `COOKIDOO_PASSWORD`, `COOKIDOO_COUNTRY`, `COOKIDOO_LOCALE`, plus a temporary `SPIKE_KEY`
- [x] 0.3 Endpoint `GET /spike?key=…`: app-style login (references §6, browser User-Agent), then for each variant its **own** test recipe "MCP Spike <timestamp> <variant>": create → PATCH → GET with `Accept: application/vnd.vorwerk.customer-recipe.full+json`. Every variant PATCHes `tools:["TM7"]` and reads `tools` back. Variants: (a) TTS over editor wording `3 Sek./Stufe 5`, (b) TTS over English `3 sec/speed 5`, (c) TTS over free text, (d) an INGREDIENT chip covering `Zwiebeln` with description `2 Zwiebeln, halbiert`, (e) TTS without temperature over `Varoma` text, (f) `prepTime`, `totalTime`, `yield` and `hints` with a source URL in the hints. Also call `GET /created-recipes/<lang>` once. Return a redacted report stating per variant: kept, rewritten (with stored text) or rejected (status and error body); whether annotations come back in the GET; the `tools` read back; the list result; each login attempt and its outcome; and every test recipe id and URL for manual deletion
- [x] 0.4 Run it on Vercel 3 times over ~1 hour (cold and warm); record how many logins ran and how many passed Cloudflare; check the recipes in Cookidoo web
- [x] 0.5 Stop and report to the user; continue only on "go". Decide from the results: de-DE label fallback if TTS free text is rejected (not just rewritten); reject `"varoma"` in v1 if (e) is not kept as a Varoma setting; drop `tools` if it has no effect with the bearer token; hints without links ("Quelle: …") if the URL is rejected. If any decision changes the plan, run `openspec-update-change` and the plan check before task 3. Remove the spike endpoint and `SPIKE_KEY` afterwards

## 1. Capture missing Cookidoo formats (user-supervised browser session)
- [x] 1.1 Mode annotation (set "Teig kneten" and "Anbraten" once in the web editor, capture XHR PATCH body) — follow-up input; cross-check with references §6
- [x] 1.2 Image upload flow (Cloudinary widget → what gets PATCHed) — moved to the image follow-up (the browser upload could not be driven from WSL; capture it there with a script)
- [x] 1.3 Create one ingredient group and one step group in the editor; capture their `type` and shape — follow-up input
- [x] 1.4 Check in the editor whether speeds above 6 are disabled at 140–160 °C, as at 120 °C
- [x] 1.5 Fold the captured formats into the change with `openspec-update-change` (design facts; specs and tasks where 1.4 changes v1), then rerun the plan check

## 2. Connector auth
- [x] 2.1 `crypto.ts`: JWS/JWE helpers with `AUTH_SECRET` (jose)
- [x] 2.2 Metadata endpoints (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`)
- [x] 2.3 `/register` stateless DCR with redirect-URI allowlist
- [x] 2.4 `/authorize` → Google OIDC redirect (pending request in signed+encrypted state/cookie)
- [x] 2.5 `/google/callback`: verify ID token, `email_verified`, allowlist; issue 60 s code; redirect to Claude callback
- [x] 2.6 `/token`: authorization_code with PKCE S256, refresh_token with allowlist re-check
- [x] 2.7 Bearer check middleware on `/mcp` with correct `WWW-Authenticate`
- [x] 2.8 Unit tests: PKCE, expiry, wrong redirect URI, not-allowed email, refresh rejected after removal from the allowlist, rotated secret; OAuth routes log no Google codes, authorization codes or tokens
- [x] 2.9 Deploy `/mcp` with the real tools; add as custom connector in **Claude Desktop**; complete Google sign-in; call `list_recipes` — re-check current Claude connector docs first

## 3. Cookidoo client
- [x] 3.1 `cookidoo.ts` (own thin client; vendored MIT parts carry a source comment): app-style login (OIDC discovery, `requestId`, `login-srv/login`, redirect chain on the CIAM origin only, code exchange with PKCE, browser User-Agent), refresh with one in-flight refresh per instance and rotated refresh token kept, in-memory cache, single retry on 401, clean full login when refresh fails
- [x] 3.2 create, patch (incl. `prepTime`, `cookTime`, `totalTime`, `yield`, `hints`), get with the full-view Accept header (normalise both response shapes, decode annotations), list
- [x] 3.3 Error mapping with stage names, text-moderation rejections recognised; no secrets in logs
- [x] 3.4 Unit tests with mocked fetch: 401 → refresh → full login → one retry; token near expiry refreshed first; concurrent calls share one refresh; rotated refresh token kept, missing one keeps the old; login blocked returns a clear error naming the stage, with no retry loop and no credentials in logs; both response shapes normalised

## 4. Recipe builder and tools
- [x] 4.1 `recipe-builder.ts`: parts → joined caller text + annotations (UTF-16 offsets), validation rules (incl. speed > 6 at 120 °C, extended per 1.4; Varoma rejected; times and yield), value-mismatch warnings; no label generation
- [x] 4.2 Tests: golden test (building the Fava example, 8 steps, with the fixture's label texts supplied as setting `text` must reproduce `fixtures/fava-patch-body.json` exactly), plus one unit test per spec scenario: missing setting text, unknown ingredient with closest match, invalid setting, speed > 6 at 120 °C, mismatch warning (incl. decimal comma, `soft`), Varoma rejected, `update_recipe` both-or-neither and metadata alone, prep time > total time, yield ≤ 0
- [x] 4.3 MCP tools `create_recipe`, `update_recipe` (ingredients+steps together; tools, times, yield, hints alone; no name), `get_recipe`, `list_recipes`, with zod schemas; descriptions carry the TM7 conventions, the de-DE label example, the no-retry rule with the check-`list_recipes`-after-a-timeout rule, the multi-part-dish rule, and "put source and image credit in hints"
- [x] 4.4 In-memory rate limit per user
- [x] 4.5 Label symbols: fill in U+E003 (reverse) and U+E002 (soft) in setting labels per design D3; tests per spec scenario; tool description says Claude may write readable text

## 5. End-to-end
- [x] 5.1 From Claude Desktop: create a test recipe via the connector; verify on cookidoo.de
- [x] 5.2 From the Claude mobile app with the computer off: create a second recipe
- [x] 5.3 On the TM7: open the recipe under My Recipes → Created Recipes; check that settings are tappable and ingredient weighing works
- [x] 5.4 Leave test recipes for the user to delete manually

## 6. Publish
- [x] 6.1 README: what it does, example prompt, architecture sketch, step-by-step hosting (Vercel deploy button, Google OAuth client with redirect URI, env vars incl. how to generate `AUTH_SECRET`, adding the custom connector in Claude), security model (allowlist, no delete, stateless tokens, rotation), limitations (no modes/image/sections/rename yet), known weak spots (login needs a browser User-Agent to pass Cloudflare; if Vorwerk changes that, login breaks first), disclaimer (unofficial, not affiliated with Vorwerk/Thermomix, personal use, may break), credits/licenses of reference projects and vendored code
- [x] 6.2 `.env.example`, MIT `LICENSE`, `vercel.json` (region `fra1`, `outputDirectory: "public"` so only `public/` is served), `.vercelignore` (keeps `openspec/` and `.env*` out of uploads), `public/robots.txt`
