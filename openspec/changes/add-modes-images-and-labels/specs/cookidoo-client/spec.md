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

### Requirement: Single-recipe delete
The client SHALL delete one Created Recipe by id via `DELETE /created-recipes/<locale>/<id>`, and only through an explicit `deleteRecipe(id)` method; the generic request stays limited to GET, POST and PATCH otherwise.

#### Scenario: Delete
- **WHEN** `deleteRecipe(id)` is called
- **THEN** it sends one DELETE for that id and nothing else
