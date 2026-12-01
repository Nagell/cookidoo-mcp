# cookidoo-client Specification

## Purpose

How the server talks to Cookidoo: the app-style login with token refresh, and the Created Recipes calls (create, read, list, patch, delete, image upload) with their timeouts and error stages.

## Requirements

### Requirement: App-style authentication
The server SHALL authenticate to Cookidoo with the email and password from environment variables using the same flow as the Cookidoo mobile app (authorization code + PKCE against Vorwerk's CIAM, client `mobile-android`, browser User-Agent on login requests), and SHALL keep the resulting access and refresh tokens only in memory.

#### Scenario: First call after cold start
- **WHEN** a tool needs Cookidoo and no token is cached
- **THEN** the server logs in once and caches the tokens with their expiry

#### Scenario: Expired access token
- **WHEN** a Cookidoo call returns 401 or the cached token is within 60 seconds of expiry
- **THEN** the server refreshes the token once, and if refresh fails performs one full login, and retries the original call once

#### Scenario: Concurrent refresh
- **WHEN** several calls on one instance find the token expiring at the same time
- **THEN** exactly one refresh runs and the others wait for it; a rotated refresh token replaces the old one, and a response without one keeps the old one

#### Scenario: Refresh rejected
- **WHEN** the refresh token is rejected (e.g. rotated away)
- **THEN** the client discards both tokens, performs one full login, and continues; each instance holds its own session

#### Scenario: Login blocked
- **WHEN** login fails (wrong credentials, captcha, bot detection, non-2xx)
- **THEN** the tool returns a clear error naming the stage that failed, without retry loops and without logging credentials

### Requirement: Created Recipe operations
The client SHALL support create, update, read, list and single-recipe delete for the account's Created Recipes, and nothing else. DELETE SHALL only be sent by `deleteRecipe(id)`.

#### Scenario: Create
- **WHEN** `createRecipe(name)` is called
- **THEN** it sends `POST /created-recipes/<locale>` with `{"recipeName": name}` and returns the new recipe id

#### Scenario: Update content
- **WHEN** `patchRecipe(id, fields)` is called with any of `ingredients`, `instructions`, `tools`, `prepTime`, `cookTime`, `totalTime`, `yield`, `hints`, `image`, `isImageOwnedByUser`
- **THEN** it sends `PATCH /created-recipes/<locale>/<id>` with JSON and returns the parsed response

#### Scenario: List
- **WHEN** `listRecipes()` is called
- **THEN** it sends `GET /created-recipes/<locale>` and returns the items and the recipe limit

#### Scenario: Read both response shapes
- **WHEN** a recipe is read (GET is sent with `Accept: application/vnd.vorwerk.customer-recipe.full+json`, which should return annotations; the plain-JSON website GET returns the flattened `{recipeIngredient, recipeInstructions, tool}` shape; PATCH responses return the rich `{ingredients, instructions, tools}` shape)
- **THEN** the client normalises both into one internal type and marks whether annotations are present; an `INGREDIENT` annotation's `description`, which the full view returns as `{text, annotations}`, is normalised to its `text` string

#### Scenario: No delete
- **WHEN** any code path other than `deleteRecipe(id)` would need deletion
- **THEN** it cannot: the request helper only allows DELETE for `deleteRecipe`, and there is no bulk or name-based delete

#### Scenario: Delete one recipe
- **WHEN** `deleteRecipe(id)` is called
- **THEN** it sends exactly one `DELETE /created-recipes/<locale>/<id>`

### Requirement: Spike validation from Vercel
Before other features are built, a minimal deployment SHALL prove that login and one create+patch+read cycle succeed when executed on Vercel, and SHALL find out how Cookidoo treats caller-written text under annotations.

#### Scenario: Spike succeeds
- **WHEN** the spike endpoint runs on Vercel with real credentials
- **THEN** for each variant below it creates its own test recipe named "MCP Spike <timestamp> <variant>", patches it with `tools:["TM7"]` and one annotated step, reads it back, and the report lists every test recipe id and URL for manual deletion

#### Scenario: TTS label variants
- **WHEN** the spike patches three steps whose TTS annotation covers (a) the exact editor wording `3 Sek./Stufe 5`, (b) English `3 sec/speed 5`, (c) free text such as `kurz zerkleinern`
- **THEN** the report states for each variant whether Cookidoo accepted it unchanged, rewrote the text (with the stored text), or rejected it

#### Scenario: Chip text different from description
- **WHEN** the spike patches a step whose `INGREDIENT` annotation covers `Zwiebeln` while `data.description` is `2 Zwiebeln, halbiert`
- **THEN** the report states whether Cookidoo accepted, rewrote or rejected it (input for the follow-up change; v1 keeps verbatim chips)

#### Scenario: Varoma, metadata, tools and list
- **WHEN** the spike patches (e) a TTS annotation without temperature over `Varoma` text, (f) `prepTime`, `totalTime`, `yield` and `hints` containing a source URL, reads `tools` back after PATCHing `["TM7"]`, and lists the recipes once
- **THEN** the report states for each whether it was kept, rewritten or rejected, and whether the read GET returned annotations

#### Scenario: Login count
- **WHEN** the spike runs repeatedly (cold and warm)
- **THEN** the report records every login attempt and whether it passed Cloudflare

#### Scenario: Free text rejected
- **WHEN** Cookidoo rejects caller-written text under a TTS annotation (variants b and c)
- **THEN** the go/no-go decision includes falling back to server-generated de-DE labels (de-DE only, checked at startup)
- If Cookidoo rewrites the text instead of rejecting it, that is accepted and there is no fallback

#### Scenario: Spike fails
- **WHEN** login or a recipe call is blocked from Vercel
- **THEN** work stops and the result (status codes, error bodies without secrets) is reported to the user for a go/no-go decision

### Requirement: Image upload
The client SHALL upload an image through Cookidoo's signed Cloudinary flow and return the value to store on the recipe.

#### Scenario: Signed upload
- **WHEN** `uploadImage(bytes)` is called
- **THEN** it requests a signature from `created-recipes/<locale>/image/signature`, posts the file to the Cloudinary upload URL with that signature, and returns the image reference in the form the recipe PATCH expects

#### Scenario: Upload rejected
- **WHEN** the signature request or the upload fails
- **THEN** it throws a `CookidooError` naming the stage (`image-signature` or `image-upload`) without logging the signature

### Requirement: Persistent token cache (conditional)
Only if Cloudflare is observed blocking repeated logins, the client SHALL persist the Cookidoo tokens in Vercel KV and reuse them across instances.

#### Scenario: Not triggered
- **WHEN** logins keep passing
- **THEN** no persistent cache is added and tokens stay in memory as in v1
