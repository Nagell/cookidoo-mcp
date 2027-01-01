# Proposal

## Why

Everyone on the allowlist writes recipes into one Cookidoo account, the one in the environment variables. Each person should use their own account. An AI client must never collect a Cookidoo password, so the login has to happen on a page of this server.

## What Changes

- After Google sign-in, the user enters their Cookidoo email and password on our page. The server logs in once, drops the password and stores only the Cookidoo tokens, encrypted. Then the browser returns to Claude as it does today.
- The tokens are encrypted with a random key per connection. Only the AI client holds that key, sealed inside the connector token. The database and the server's own secrets together cannot decrypt the tokens.
- A database (Neon Postgres) recognises a returning user by their Google email and loads their settings.
- An `/account` page lets users change the language, see their connections, disconnect one, or delete everything after a confirmation.
- A new tool, `account_settings`, gives the user a link to that page from the chat.
- The page says in plain words what is stored, and an accordion holds the details and the disclaimer.
- Every tool call uses the Cookidoo account, country and language of the user who makes it.
- **BREAKING**: sign-in can be opened to every Google account with `ALLOWED_EMAILS=*`. A list still restricts it. The hosted instance switches to `*`.
- **BREAKING**: `COOKIDOO_EMAIL` and `COOKIDOO_PASSWORD` are removed. Every user, the owner included, links an account. `COOKIDOO_COUNTRY` and `COOKIDOO_LOCALE` only preselect the form.
- **BREAKING**: `DATABASE_URL`, `OPERATOR_NAME` and `OPERATOR_CONTACT` are required.

Out of scope: sign-in without a Google account, and ChatGPT support (its own change, because it needs other redirect addresses and a real test).

## Capabilities

### New Capabilities

- `account-linking`: the link page, encryption, settings, the account page, deletion and the notice.

### Modified Capabilities

- `connector-auth`: open or restricted sign-in, and a code is only issued after a Cookidoo login.
- `cookidoo-client`: tokens come from the caller's connection and are refreshed across instances; no login from environment variables.
- `mcp-recipe-tools`: the `account_settings` tool, and the label language follows the user's settings.

## Impact

- Code: new `src/accounts/` (storage, encryption) and `src/http/account/` (pages); changes in `src/http/oauth/`, `src/http/middleware.ts`, `src/cookidoo/auth.ts`, `src/http/app.ts`, `src/config/env.ts`, `src/mcp/` and `api/index.ts`.
- Dependency: `@neondatabase/serverless`. Hosting: a Neon project in Frankfurt, next to the Vercel function.
- Google: the OAuth app has to be published ("In production"), otherwise only listed test users can sign in.
- Docs: README (setup, security model, diagram), `.env.example`, the info page and the skill's setup guide.
