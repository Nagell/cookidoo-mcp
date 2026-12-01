# Design

## Context

See proposal.md for why. Baseline on `main` after the PR #2 merge (1.0.0, review fixes included): `pnpm typecheck` clean, `pnpm test` 153 tests in 7 files, all green. Line counts and the jobs each file mixes:

| File | Lines | What it mixes |
| --- | --- | --- |
| `src/app.ts` | 39 | Hono app, request-log middleware, `/mcp` route with rate limit, 404 and error handler |
| `src/config.ts` | 44 | `AuthConfig`, `loadAuthConfig`, `isAllowedEmail`. The `COOKIDOO_*` variables are read in `api/index.ts` instead |
| `src/errors.ts` | 7 | `ValidationError` |
| `src/mcp.ts` | 15 | stateless `handleMcp`; imports `../package.json` for the version |
| `src/labels.ts` | 65 | `Labels`, `GERMAN`, `ENGLISH`, `labelsFor`, `formatTime`; type-imports `ModeName` from modes.ts while modes.ts imports `formatTime` from it (type-only cycle) |
| `src/crypto.ts` | 116 | HKDF key derivation, JWS sign/verify, JWE seal/unseal |
| `src/google.ts` | 78 | Google OIDC authorize URL and code exchange |
| `src/modes.ts` | 148 | mode names, private-use symbols, per-mode validation, annotation build and decode |
| `src/recipe-builder.ts` | 225 | step building, manual temperature and speed rules, device rules (TM7-only modes, manual Varoma, Varoma encoding), label symbol filling, mismatch warnings, fuzzy ingredient hint; type-imports from cookidoo.ts; re-exports `ValidationError` |
| `src/cookidoo.ts` | 562 | CIAM endpoints and client id, `RECIPE_ID`, timeouts and the `timed()` fetch wrapper, cookie jar, PKCE login, refresh, token cache, recipe API, Cloudinary upload, response types, normalisation, PATCH body |
| `src/images.ts` | 187 | Openverse search, `cleanText` for uploader text (used by search and credit line), SSRF-safe download, base64 decode, sharp crop, CC credit line with German and English words inline, Cookidoo image path detection (its regex duplicates `IMAGE_PATH` in cookidoo.ts) |
| `src/tools.ts` | 484 | `RecipeStore`, `ToolContext`, guide examples per language, `guide()`, zod schemas, `DEVICES`, `metadataFields`, `stepToParts`, `presentRecipe`, MCP result helpers, error texts, `RateLimitError`, `createRateLimiter`, six handlers; `prepareImage`, `withCredit`, `isCreditLine` (hard-codes `Bild|Image`) and the reads of stored tools and hints on update are closures inside `registerTools` |
| `src/oauth.ts` | 495 | OAuth metadata, DCR, authorize, Google callback, token endpoint, bearer middleware, all their helpers and TTLs |
| `api/index.ts` | 25 | Vercel entry: loads config, reads `COOKIDOO_*`, builds the client and app |

Other constraints found in the repo:

- Tests (`test/*.test.ts`, flat; `google.test.ts` drives `createGoogleAuth` against a stubbed `fetch`) reach the tools only through `registerTools` plus the SDK's in-memory client, so handler internals can move freely. Direct imports from `src/` used by tests: `createApp`, `loadAuthConfig`, `AuthConfig`, `GoogleAuth`, `GoogleIdentity`, `CookidooClient`, `CookidooError`, `normalizeRecipe`, `toPatchBody`, `RecipeAnnotation`, `PatchFields`, `Recipe`, `GERMAN`, `ENGLISH`, `labelsFor`, `formatTime`, `buildMode`, `ModeInput`, `buildSteps`, `StepInput`, `ValidationError` (imported from recipe-builder.ts), `createGoogleAuth`, `stepToParts`, `registerTools`, `guide`, `createRateLimiter`, `RateLimitError`, `RecipeStore`, `cookidooImagePath`, `creditLine`, `cropSquare`, `downloadImage`, `findImages`, `MAX_IMAGE_BYTES`.
- `cookidoo.test.ts` stubs global `fetch` and drives `CookidooClient` through its public methods only, so the login code can move out of the class.
- No vitest config: the default include finds `**/*.test.ts`. `tsconfig.json` includes `api`, `src`, `test`. `.vercelignore` drops `test/` and `openspec/` from the upload. CI runs `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`.
- `README.md` line 102 lists the source files by name.
- Exports with no importer outside their file: `extractRequestId`, `isAllowedRedirectUri`, `MODE_SYMBOLS`, `REVERSE_SYMBOL`, `SOFT_SYMBOL`, `normalizeSpeed`, `normalizeLabel`, `FULL_VIEW_ACCEPT`.

## Goals / Non-Goals

**Goals:**

- Each file has one job and each folder is one layer with a written import rule.
- Every per-language string lives in one file per language.
- Tool files are thin: parse, rate-check, call a service, format.
- Every step of the move keeps `pnpm typecheck` and all 153 tests green.

**Non-Goals:**

- No behaviour change at all: tool names, descriptions, schemas, output JSON, error texts, HTTP routes, headers and status codes stay byte-for-byte the same.
- No new dependency (no lint plugin for import rules, no DI container, no path aliases).
- No new tests and no rewrite of existing test logic; only import paths change.
- No change to the specs in `openspec/specs/`.

## Decisions

### D1. Target layout

The owner's layout, refined against the code. Additions to it are marked *(new)* and justified below the tree.

```
src/
  config/
    env.ts             AuthConfig, CookidooConfig, loadAuthConfig, loadCookidooConfig, isAllowedEmail
  constants/
    devices.ts         DEVICES, Device, DEFAULT_DEVICES
    cookidoo.ts        CIAM URLs, client id, redirect URI, scope, User-Agent, token margin, login redirect cap,
                       FULL_VIEW_ACCEPT, Cloudinary URL/key/preset, IMAGE_PATH pattern, YIELD_UNITS,
                       RECIPE_ID, LOGIN/API/UPLOAD timeouts
    modes.ts (new)     MODE_NAMES, ModeName, MODE_SYMBOLS
  i18n/
    de.ts              GERMAN
    en.ts              ENGLISH
    index.ts           Labels, labelsFor, formatTime
  domain/
    errors.ts (new)    ValidationError, RateLimitError
    modes.ts           ModeInput, BuiltMode, buildMode, modeFromAnnotation
    device-rules.ts    TM7-only modes, manual Varoma rule, Varoma encoding per device
    recipe-builder.ts  step types, buildSteps, stepToParts, label normalisation, warnings
    metadata.ts (new)  Metadata, metadataFields
    images.ts (new)    cleanText, creditLine, cookidooImagePath
  cookidoo/
    errors.ts (new)    CookidooError, LoginStage, ImageStage, timed
    types.ts           Recipe, RecipeStep, RecipeAnnotation, RecipeYield, RecipeSummary, PatchFields
    normalize.ts       asRecord, normalizeRecipe, toPatchBody
    auth.ts            CiamSession: discovery, PKCE login, refresh, single-flight renew, cookie jar
    client.ts          CookidooClient, RecipeStore
  auth/ (new)
    tokens.ts          deriveKeys, sign, verify, seal, unseal (today's crypto.ts)
    google.ts          GoogleAuth, createGoogleAuth
  services/
    images.ts          findImages, downloadImage, decodeBase64Image, cropSquare, prepareImage, withCredit, isCreditLine
    recipes.ts         planCreate, saveCreate, planUpdate, applyUpdate, deleteConfirmed, RecipeNotFilledError
  mcp/
    server.ts          handleMcp, registerTools, ToolContext
    guide.ts           guide(labels)
    schemas.ts         zod schemas (setting, mode, part, step, metadata, create, update)
    results.ts (new)   ok, fail, describeError, reason, presentRecipe
    tools/             create-recipe.ts, update-recipe.ts, get-recipe.ts, list-recipes.ts, find-image.ts, delete-recipe.ts
  http/
    app.ts             createApp, AppEnv, AppDeps: mounts middleware, OAuth routes and /mcp
    middleware.ts      requestLog, requireBearer, createRateLimiter
    oauth/
      shared.ts (new)  OAuthDeps, AuthVariables, TTLs, redirect URI checks, PKCE, safeEqual, page, oauthError, issueTokens
      metadata.ts      protected-resource and authorization-server metadata
      register.ts      POST /register
      authorize.ts     GET /authorize
      callback.ts      GET /google/callback
      token.ts         POST /token
```

Why the additions:

- `constants/modes.ts`: `i18n` needs `ModeName` for `Labels.modes`, and `domain/modes.ts` needs `formatTime` from `i18n`. With the names in `constants/`, the import graph has no cycle, not even the type-only one there is today.
- `domain/errors.ts`: `ValidationError` is thrown by domain and services; `RateLimitError` is thrown by the limiter (`http`) and recognised by `describeError` (`mcp`). One leaf file lets both layers import it without `mcp` importing `http`.
- `domain/metadata.ts`: `metadataFields` is pure validation (prep ≤ total, sent together) and mapping. It gets its own `Metadata` interface so domain does not depend on zod types.
- `domain/images.ts`: `creditLine` and `cookidooImagePath` are pure and tested directly; the rest of `images.ts` does I/O. `cleanText` is exported from here because `creditLine` (domain) and `findImages` (services) both call it.
- `cookidoo/errors.ts`: `auth.ts` and `client.ts` both throw `CookidooError` and both call `timed` (which throws it on a timeout). In `client.ts` it would make `auth.ts → client.ts → auth.ts` a value cycle.
- `auth/`: `crypto.ts` and `google.ts` (owner decision 2026-12-01). `config/env.ts` calls `deriveKeys`, so token code cannot live under `http/oauth/` without `config` importing `http`.
- `mcp/results.ts`: `create` and `update` and `get` share `ok`, `fail`, `describeError`, `reason`, `presentRecipe`.
- `http/oauth/shared.ts`: helpers used by two or more route files (`redirectWith` by authorize and callback, `issueTokens` and `safeEqual` by token and callback, the Google redirect URI by authorize and callback).

`mountOAuth` goes away: `http/app.ts` calls the five `mountX(app, deps)` functions in today's order (metadata, register, authorize, callback, token). No test imports `mountOAuth`.

### D2. Move map

Every current export (and the non-exported code that moves with a purpose). "private" means the symbol stays unexported in its new file.

| Current | Symbol | New file |
| --- | --- | --- |
| app.ts | `AppEnv` (becomes an interface), `AppDeps`, `createApp` | `http/app.ts` |
| app.ts | inline log middleware | `http/middleware.ts` as `requestLog` |
| config.ts | `AuthConfig`, `loadAuthConfig`, `isAllowedEmail`, `required` (private) | `config/env.ts` |
| api/index.ts | `COOKIDOO_EMAIL/PASSWORD/COUNTRY/LOCALE` reads with their defaults | `config/env.ts` as `CookidooConfig` + `loadCookidooConfig` |
| cookidoo.ts | `CookidooConfig` | `config/env.ts` |
| errors.ts | `ValidationError` | `domain/errors.ts` |
| tools.ts | `RateLimitError` | `domain/errors.ts` |
| tools.ts | `createRateLimiter` | `http/middleware.ts` |
| mcp.ts | `handleMcp` | `mcp/server.ts` |
| labels.ts | `Labels`, `labelsFor`, `formatTime` | `i18n/index.ts` (also re-exports `GERMAN`, `ENGLISH`) |
| labels.ts | `GERMAN` / `ENGLISH` | `i18n/de.ts` / `i18n/en.ts` |
| tools.ts | `EXAMPLES.de` / `EXAMPLES.en` | `Labels.examples` in `i18n/de.ts` / `i18n/en.ts` |
| images.ts | `"Bild"/"Image"`, `"Foto"/"Photo"`, `"von"/"by"`, `"Quelle"/"Source"` | `Labels.credit` in `i18n/de.ts` / `i18n/en.ts` |
| modes.ts | `MODE_NAMES`, `ModeName`, `MODE_SYMBOLS` | `constants/modes.ts` |
| modes.ts | `ModeInput`, `BuiltMode`, `buildMode`, `modeFromAnnotation`, private tables and helpers | `domain/modes.ts` |
| recipe-builder.ts | `SettingInput`, `StepPart`, `StepInput`, `BuildOptions`, `BuildResult`, `buildSteps`, `normalizeSpeed`, `normalizeLabel`, `REVERSE_SYMBOL`, `SOFT_SYMBOL`, private helpers | `domain/recipe-builder.ts` |
| recipe-builder.ts | `export { ValidationError }` re-export | removed; tests import from `domain/errors.ts` |
| recipe-builder.ts | `TM7_ONLY_MODES` check (201), manual Varoma check (95-97), Varoma encoding (107) | `domain/device-rules.ts` as `assertModeOnDevices`, `assertManualVaroma`, `varomaTemperature` |
| tools.ts | `stepToParts` | `domain/recipe-builder.ts` (the inverse of `buildSteps`) |
| tools.ts | `metadataFields`, `Metadata` (becomes interface `Metadata`) | `domain/metadata.ts` |
| tools.ts | `DEVICES` | `constants/devices.ts` (with `DEFAULT_DEVICES = ["TM7"]`, used by today's three `["TM7"]` literals) |
| tools.ts | yield unit list | `constants/cookidoo.ts` as `YIELD_UNITS` |
| cookidoo.ts | CIAM, OAuth client, User-Agent, margin, redirect cap, `FULL_VIEW_ACCEPT`, Cloudinary constants, `IMAGE_PATH`, `RECIPE_ID`, `LOGIN_/API_/UPLOAD_TIMEOUT_MS` | `constants/cookidoo.ts` |
| cookidoo.ts | `timed` | `cookidoo/errors.ts` (exported for `auth.ts` and `client.ts`) |
| cookidoo.ts | `recipePath` (private method) | stays private in `client.ts` |
| cookidoo.ts | `CookidooError`, `LoginStage`, `ImageStage` | `cookidoo/errors.ts` |
| cookidoo.ts | `RecipeAnnotation`, `RecipeStep`, `RecipeYield`, `Recipe`, `RecipeSummary`, `PatchFields` | `cookidoo/types.ts` |
| cookidoo.ts | `asRecord`, `textOf`, `numberOf`, `normalizeAnnotation`, `normalizeRecipe`, `toPatchBody`, `snippet` | `cookidoo/normalize.ts` (`asRecord`, `snippet` exported for client and auth) |
| cookidoo.ts | `CookieJar`, `base64url`, `extractRequestId`, `Tokens`, `OidcConfig`, `discovery`, `login`, `refresh`, `applyTokens`, `ensureToken`, `renew`, `refreshOrLogin`, `assertLoginPageOrigin`, `assertCiamOrigin` | `cookidoo/auth.ts` as class `CiamSession` with `accessToken()` and `renew()` |
| cookidoo.ts | `CookidooClient` (recipe and image methods, `request`, `send`) | `cookidoo/client.ts`; holds one `CiamSession` |
| tools.ts | `RecipeStore` | `cookidoo/client.ts` (it is a `Pick` of the class) |
| crypto.ts | `TokenType`, `Keys`, `TokenOptions`, `Claims`, `deriveKeys`, `sign`, `verify`, `seal`, `unseal` | `auth/tokens.ts` |
| google.ts | `GoogleIdentity`, `GoogleAuth`, `createGoogleAuth` | `auth/google.ts` |
| images.ts | `cleanText`, `creditLine`, `cookidooImagePath` | `domain/images.ts` (`cleanText` exported for `services/images.ts`) |
| images.ts | `MAX_IMAGE_BYTES`, `FoundImage`, `Lookup`, `findImages`, `downloadImage`, `decodeBase64Image`, `cropSquare`, private helpers | `services/images.ts` |
| tools.ts | `prepareImage` (closure), `withCredit` (closure), `isCreditLine`, `ImageInput` | `services/images.ts` (`ImageInput` as a plain union, not `z.infer`; `isCreditLine` builds its pattern from `GERMAN.credit.image` and `ENGLISH.credit.image` instead of the `Bild|Image` literal, because stored hints may be in either language) |
| tools.ts | create handler body after validation | `services/recipes.ts` `planCreate` (sync: metadata + build) and `saveCreate` (create, patch, image, read back) |
| tools.ts | update handler body | `services/recipes.ts` `planUpdate` (validation, stored tools, image, stored hints) and `applyUpdate` (patch, read back) |
| tools.ts | delete handler body | `services/recipes.ts` `deleteConfirmed` |
| tools.ts | `ToolContext`, `registerTools` | `mcp/server.ts` |
| tools.ts | `guide` | `mcp/guide.ts` |
| tools.ts | `setting`, `mode`, `part`, `step`, `metadata`, `createSchema`, `updateSchema` | `mcp/schemas.ts` |
| tools.ts | `ok`, `fail`, `describeError`, `reason`, `presentRecipe` | `mcp/results.ts` |
| tools.ts | six `server.registerTool` calls | `mcp/tools/<tool>.ts`, each `export function registerX(server, ctx, labels)` |
| oauth.ts | `OAuthDeps`, `AuthVariables`, `isAllowedRedirectUri`, TTLs, `SESSION_MAX`, `nowSeconds`, `NONCE_COOKIE`, `CLAUDE_CALLBACKS`, `parseUrl`, `isLoopback`, `redirectMatches`, `pkceS256`, `safeEqual`, `page`, `oauthError`, `redirectWith`, `readClient`, `issueTokens` | `http/oauth/shared.ts` |
| oauth.ts | the two metadata routes / `/register` / `/authorize` / `/google/callback` / `/token` | `http/oauth/metadata.ts` / `register.ts` / `authorize.ts` / `callback.ts` / `token.ts` |
| oauth.ts | `mountOAuth` | removed; `http/app.ts` calls the five mount functions |
| oauth.ts | `requireBearer` | `http/middleware.ts` |

Unused exports listed in Context stay exported only if another file imports them after the move; otherwise they become module-private.

Cycles checked:

- `labels.ts ↔ modes.ts` (type-only today): removed by `constants/modes.ts`.
- `cookidoo/auth.ts ↔ cookidoo/client.ts`: avoided by `cookidoo/errors.ts`; `auth.ts` imports nothing from `client.ts`.
- `domain → cookidoo`: `recipe-builder.ts` and `metadata.ts` need `RecipeStep`, `RecipeAnnotation`, `PatchFields`. They import them with `import type` from `cookidoo/types.ts`, which holds only interfaces, so domain still runs without I/O. `cookidoo/` never imports `domain/`.
- `services → mcp` (would come from `z.infer` types for image and metadata input): avoided by plain interfaces in `domain/metadata.ts` and `services/`; `tsc` checks that the parsed zod input is assignable at each call site, so drift fails the typecheck.
- `mcp → http` (would come from `RateLimitError`): avoided by `domain/errors.ts`.
- `config → auth/tokens.ts` (value) and `auth/google.ts → config` (type): different files, no cycle.

### D3. Dependency rules

A layer imports only from layers listed for it. All imports of types use top-level `import type`.

| Layer | May import |
| --- | --- |
| `constants` | nothing |
| `config` | `constants`, `auth/tokens.ts` (for `deriveKeys`) |
| `i18n` | `constants` |
| `domain` | `constants`, `i18n`, `domain`, and `import type` from `cookidoo/types.ts`; no `node:` I/O modules, no `fetch`, no `sharp` |
| `cookidoo` | `constants`, `config` (types), `cookidoo` |
| `auth` | `config` (types), `jose`, `node:crypto` |
| `services` | `constants`, `i18n`, `domain`, `cookidoo` |
| `mcp` | `constants`, `i18n`, `domain`, `cookidoo` (types and `CookidooError`), `services`, the MCP SDK, `zod` |
| `http` | `config`, `auth`, `domain` (errors), `mcp`, `hono` |
| `api/index.ts` | `config`, `i18n`, `cookidoo/client.ts`, `auth/google.ts`, `http/app.ts` |

So the call path is `api → http → mcp → services → cookidoo / domain`. `get_recipe` and `list_recipes` call the store directly from their tool file: they have no logic beyond the store call and `presentRecipe`, and a pass-through service would add a file and nothing else.

The rules are checked in review, not by a tool (no new dependency). A one-off `grep -rn "from \"\.\./" src/<layer>` during the move is enough.

### D4. Services and the error texts

Tool outputs must stay identical, and today the handlers produce different error texts per phase. The service split follows those phases:

- create: `planCreate(input, labels)` throws before any Cookidoo call → `fail(describeError(e))`. `saveCreate(store, input, plan, deps)` calls `createRecipe`; a failure there is also `fail(describeError(e))`. Once the id exists, any failure is wrapped in `RecipeNotFilledError { id, url, cause }`, and the tool returns today's text `"<describeError(cause)>. The recipe was created but not filled in; …"` with `{ id, url }`. An image failure stays a warning inside `saveCreate`.
- update: `planUpdate` (both-or-neither check, metadata, stored tools, build, image, stored hints, "Nothing to update") → `fail(reason(e), ValidationError ? {} : { id })`; `applyUpdate` (patch, read back) → `fail(describeError(e), { id })`.
- delete: `deleteConfirmed(store, id, confirmName)` returns `{ deleted: true, name }` or `{ deleted: false, name }`; the tool builds today's two outputs.
- `ctx.checkRate()` stays the first line inside each tool's first `try`, as now.

Call order against the store (create, patch, upload, patch, get) must stay the same; `tools.test.ts` and `images.test.ts` assert on `fake.calls` order.

### D5. Translations

`Labels` grows two fields, both filled from today's literals:

```ts
interface Labels {
  lang: Lang;                 // keyof the table in i18n/index.ts
  modes: Record<ModeName, string>;
  minutes: string; seconds: string; speed: string;
  credit: { image: string; photo: string; by: string; source: string };
  examples: { labels: string; reverse: string; soft: string; stored: string; chip: string; chipShort: string; oneAction: string; parts: string };
}
```

`creditLine` and `guide` read these fields instead of branching on `lang`. `i18n/index.ts` holds `const TABLES = { de: GERMAN, en: ENGLISH }` and `labelsFor` looks the language prefix up in it, keeping the German fallback and the warning text. A new language is a copy of `en.ts` filled from `https://cookidoo.<cc>/created-recipes/<locale>/<id>/edit/ingredients-and-preparation-steps?active=steps` (see `add-modes-images-and-labels/editor-inventory.md`, "Where the editor's texts come from"), plus one entry in `TABLES`. A short comment at the top of `en.ts` says this.

### D6. Small cleanups inside the move

Only where the move touches the code anyway, and each covered by existing tests:

- `IMAGE_PATH` (cookidoo.ts:48) and the regex in `cookidooImagePath` (images.ts:185) share one pattern source in `constants/cookidoo.ts`; each keeps its own anchors.
- `AppEnv` becomes an interface (project style). If Hono's `Env` constraint rejects it, keep the type alias with a one-line reason.
- Enums stay `as const` arrays with a derived type (`MODE_NAMES`, `DEVICES`, `YIELD_UNITS`).

### D7. Tests and api/index.ts

Owner decision (2026-12-01): tests live next to the module they test (`src/domain/modes.test.ts` next to `src/domain/modes.ts`). Vitest's default include already finds `**/*.test.ts`, so no config change is needed. Shared helpers move to `test/support/` (`fake-store.ts`, the Fava fixture); that folder holds no tests.

Where today's tests go:

| Today | New place | Note |
| --- | --- | --- |
| `test/modes.test.ts` | `src/domain/modes.test.ts` | the device-rule cases may split into `src/domain/device-rules.test.ts` if that file exists |
| `test/recipe-builder.test.ts` | `src/domain/recipe-builder.test.ts` | Fava fixture from `test/support/` |
| `test/images.test.ts` | `src/domain/images.test.ts` (pure parts) and `src/services/images.test.ts` (download, Openverse); the tool-level image cases go to `src/mcp/tools/images.test.ts` | |
| `test/cookidoo.test.ts` | `src/cookidoo/client.test.ts` (and `normalize.test.ts` for the normalizeRecipe cases) | |
| `test/tools.test.ts` | `src/mcp/server.test.ts` | runs the tools end to end through the in-memory MCP client and a fake store |
| `test/oauth.test.ts` | `src/http/oauth/oauth.test.ts` | |
| `test/google.test.ts` | `src/auth/google.test.ts` | |
| `test/fake-store.ts`, `test/fixtures/` | `test/support/` | helpers only |

Each migration step moves the tests of the code it moves (`git mv`, then fix imports), so the 153 tests stay green at every step. `.vercelignore` gains `src/**/*.test.ts` so tests are not uploaded; the function bundle only contains what `api/index.ts` imports either way.

`api/index.ts` becomes: `loadAuthConfig()`, `loadCookidooConfig()`, `new CookidooClient(cookidoo)`, `createApp({ config, google, store, labels: labelsFor(cookidoo.locale) })`. The client stays module-level so the Cookidoo token stays cached while the instance is warm (keep that comment).

### D8. Comment pass

A doc comment (one or two lines, what and why, not how) on every exported function that lacks one today: `loadAuthConfig`, `isAllowedEmail`, `deriveKeys`, `sign`, `verify`, `seal`, `unseal`, `createGoogleAuth`, `createApp`, `buildMode`, `buildSteps`, `toPatchBody`, `findImages`, `decodeBase64Image`, `registerTools`, `guide`, `requireBearer`, and every new function (`loadCookidooConfig`, the service functions, the `mountX` functions, the `registerX` tool functions, the device-rule functions). Existing good comments move with their code.

Comments at non-obvious places (current file:line):

- recipe-builder.ts:185, 192, 198: offsets and lengths are UTF-16 code units, which is what `String.length` counts; the Thermomix symbols are single BMP private-use characters, so they count as 1. Same note at tools.ts:184-191 (`stepToParts` slices with the same units).
- recipe-builder.ts:94-96 and 105-106: manual Varoma is not offered on the TM7; Varoma is written with `unit: "C"` when a TM6 is selected and without a unit for TM5 only, as the editor does. Goes to `domain/device-rules.ts`.
- recipe-builder.ts:188-189: browning and steaming exist only on the TM7.
- modes.ts:28-37: the symbols are private-use characters the Thermomix font draws; they must be copied exactly.
- cookidoo.ts:63-82 and 286-303: the login follows redirects by hand (`redirect: "manual"`) because `fetch` does not keep cookies across hops; the jar carries the CIAM session cookies per host through the chain; 298 and 335 pin each hop to the expected hosts.
- cookidoo.ts:233-240: one renew at a time, because the CIAM refresh token rotates and a second concurrent refresh with the old token could be rejected (existing comment, keep it next to `renew`).
- cookidoo.ts:376-377: keep the previous refresh token when the response has none; 43200 s (12 h) when `expires_in` is missing.
- cookidoo.ts:191-194: one retry after a 401: the cached token can be rejected before its expiry time (for example after a login elsewhere), so renew once and resend.
- cookidoo.ts:197: text moderation is detected from the error body text.
- cookidoo.ts:474-477: `isImageOwnedByUser: true` goes with every uploaded image path.
- images.ts:65-73 and 87-100: private-address check and same-host redirects keep the download from reaching internal hosts; each hop is checked again.
- tools.ts:345-346 and 355: on update, stored tools and hints are read from Cookidoo when the input does not carry them. Goes to `services/recipes.ts`.
- oauth.ts:420-446: refresh tokens are stateless and not single-use; each refresh issues a new pair, the old token stays valid until it expires, and the allow-list is checked again (441). Revoking means removing the email or rotating `AUTH_SECRET`.
- app.ts:19-20: never log the query string (keep the existing comment in `requestLog`).

No comment restates the code; comments that do today are left alone unless the move touches them.

## Risks / Trade-offs

- [Vercel bundles `api/index.ts` by tracing its imports] → Relative `.js` imports under `src/` are traced like today; nothing loads files by computed path. Check with one preview deploy after the last step and a call to `/.well-known/oauth-authorization-server` and one `list_recipes`.
- [`mcp/server.ts` reads `../../package.json` with an import attribute] → `tsc` fails if the path is wrong; `resolveJsonModule` is already on. The preview deploy confirms the version in `initialize`.
- [Public exports used by tests move] → Each step updates the test imports in the same commit; `tsc` covers `test/` through `tsconfig.json` `include`.
- [Error texts or call order change while code moves into services] → No tool test is edited except imports, and they assert on texts and `fake.calls` order. A test that needs a change beyond imports means the refactor changed behaviour.
- [`Labels` grows; a missing key in a new language] → `Labels` is an interface and `de.ts`/`en.ts` are typed with it, so a missing key is a type error.
- [More files (13 → about 40)] → Accepted for one job per file; no barrels, so each import names the file it needs.
- [Merge conflicts with work still on `feat/modes-images-and-labels`] → Start only after that branch is merged and archived, on a new branch; land it in one PR with one commit per step so reviewers can follow the moves.
- [Git history of moved code] → Use `git mv` for files that move nearly whole (config, crypto, google, errors, modes, recipe-builder, mcp, app) in a commit before editing them, so rename detection keeps `git log --follow` working.

## Migration Plan

Each step ends with `pnpm -s typecheck` and `pnpm -s test` green (126 tests) and one commit. Steps go from the leaves up, so every step only changes importers of the moved code.

1. `constants/` (devices, cookidoo, modes) and `config/env.ts` (move `config.ts`, add `loadCookidooConfig`, `CookidooConfig`); `api/index.ts` uses it.
2. `i18n/` (split `labels.ts`; add `credit` and `examples` to `Labels`); `images.ts` and `tools.ts` read from them.
3. `domain/` (`errors.ts` with `RateLimitError`, `modes.ts`, `device-rules.ts`, `recipe-builder.ts` with `stepToParts`, `metadata.ts`, `images.ts`).
4. `cookidoo/` (`errors`, `types`, `normalize`, `auth` with `CiamSession`, `client` with `RecipeStore`).
5. `auth/` (`crypto.ts` → `tokens.ts`, `google.ts`).
6. `services/` (`images.ts`, `recipes.ts`); `tools.ts` handlers call them, still in one file.
7. `mcp/` (`server`, `guide`, `schemas`, `results`, `tools/*`); delete `tools.ts` and `mcp.ts`.
8. `http/` (`app`, `middleware`, `oauth/*`); delete `oauth.ts` and `app.ts`.
9. Comment pass (D8), `README.md` source line, then a preview deploy and a smoke test from Claude.

Rollback: every step is its own commit; revert the PR or the last steps. Nothing is stored, so there is no data to migrate.

## Open Questions

None. Decided 2026-12-01: `crypto.ts` and `google.ts` go to `src/auth/`; tests sit next to their modules (D7).
