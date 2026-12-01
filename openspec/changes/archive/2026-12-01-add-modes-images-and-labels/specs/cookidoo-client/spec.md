# cookidoo-client

## ADDED Requirements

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

## MODIFIED Requirements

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
