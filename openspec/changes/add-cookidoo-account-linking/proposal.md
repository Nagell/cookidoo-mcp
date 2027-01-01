# Proposal

## Why

Everyone on the allowlist writes recipes into one Cookidoo account, the one in the environment variables. Each person should use their own account. An AI client must never collect a Cookidoo password, so the login has to happen on a page of this server.

## What Changes

- The user enters their Cookidoo email and password on a page of this server, which replaces Google sign-in. The server logs in once, drops the password and stores only the Cookidoo tokens, encrypted. Then the browser returns to Claude as it does today.
- The tokens are encrypted with a random key per connection. Only the AI client holds that key, sealed inside the connector token. The database and the server's own secrets together cannot decrypt the tokens.
- A database (Neon Postgres) recognises a returning user by their Cookidoo account and loads their settings.
- An `/account` page lets users change their Cookidoo site (country and language), see their connections, disconnect one, delete everything after a confirmation, or log out.
- A new tool, `account_settings`, gives the user a link to that page from the chat.
- The login page and the settings page themselves are a separate change, `add-login-page`, so that two people can work at the same time. This change provides the addresses behind them, as agreed in [docs/login-contract.md](../../../docs/login-contract.md) and [docs/account-contract.md](../../../docs/account-contract.md).
- The info page at `/` gets the look of the new pages.
- Every tool call uses the Cookidoo account and site of the user who makes it. Germany, Austria, Switzerland (German) and the United Kingdom are offered first, because one login was tested on all four.
- ChatGPT can connect as well. Today it stops at the first OAuth step, because `/register` only accepts Claude's callback addresses and apps on the same computer.
- A daily job removes expired data.
- Database changes are applied automatically during the production deployment.
- Image downloads close a known gap (scan finding s4-5) that mattered less while only friends could use the server.
- **BREAKING**: Google sign-in and the allowlist are removed, with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ALLOWED_EMAILS`. Everyone with a Cookidoo account can use the server.
- **BREAKING**: `COOKIDOO_EMAIL` and `COOKIDOO_PASSWORD` are removed. Every user, the owner included, links an account. `COOKIDOO_COUNTRY` and `COOKIDOO_LOCALE` are removed too; the browser language preselects the site.
- **BREAKING**: `DATABASE_URL`, `CRON_SECRET`, `OPERATOR_NAME` and `OPERATOR_CONTACT` are required.

Out of scope: the HTML, CSS, JavaScript and texts of the login and settings pages (`add-login-page`).

## Capabilities

### New Capabilities

- `account-linking`: the addresses behind the login and settings pages, encryption, settings and deletion.

### Modified Capabilities

- `connector-auth`: the Cookidoo login replaces Google sign-in and the allowlist; ChatGPT as a client.
- `cookidoo-client`: tokens come from the caller's connection and are refreshed across instances; no login from environment variables.
- `mcp-recipe-tools`: the `account_settings` tool, and the label language follows the user's site; safer image downloads.

## Impact

- Code: new `src/accounts/` (storage, encryption), `src/http/login/` and `src/http/account/` (addresses behind the pages); changes in `src/http/oauth/`, `src/http/middleware.ts`, `src/cookidoo/auth.ts`, `src/http/app.ts`, `src/config/env.ts`, `src/mcp/`, `src/services/images.ts`, `api/index.ts` and `vercel.json` (daily job, build step, headers).
- Depends on `add-login-page`, which has to be merged first. Both change only `add-login-page/texts.md`.
- Dependency: `@neondatabase/serverless`. Hosting: a Neon project in Frankfurt, next to the Vercel function.
- Removed: `src/auth/google.ts`, `src/http/oauth/callback.ts` and the Google OAuth app, and `scripts/image-probe.ts`, a finished experiment that logged in with the variables.
- Docs: README (setup, security model, diagram), `.env.example`, the info page and the skill's setup guide.
