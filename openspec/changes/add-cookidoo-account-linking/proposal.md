# Proposal

## Why

Everyone on the allowlist writes recipes into one Cookidoo account, the one in the environment variables. Family and friends should each use their own account. Claude must never collect a Cookidoo password, so the login has to happen on a page of this server.

## What Changes

- After Google sign-in, a user without a linked Cookidoo account sees a page where they enter their Cookidoo email and password. The server logs in once, drops the password and stores only the Cookidoo tokens, encrypted. Then the browser returns to Claude as it does today.
- A database holds one linked account per allowed Google email.
- An `/account` page shows the link status and lets the user link again or disconnect, which deletes the stored data.
- The page says in one visible sentence what is stored. Details are in an accordion below the form.
- Every tool call uses the Cookidoo account, country and language of the user who makes it.
- **BREAKING**: `COOKIDOO_EMAIL` and `COOKIDOO_PASSWORD` are removed. Every user, the owner included, links an account once. `COOKIDOO_COUNTRY` and `COOKIDOO_LOCALE` only preselect the form.
- **BREAKING**: `DATABASE_URL` and `CREDENTIALS_KEY` are required.

Out of scope: opening the server to people outside `ALLOWED_EMAILS`, several Cookidoo accounts per user, and ChatGPT support (its own change, because it needs other redirect addresses and a real test).

## Capabilities

### New Capabilities

- `account-linking`: the link page, what is stored and how, the account page and deletion.

### Modified Capabilities

- `connector-auth`: a code is only issued once a Cookidoo account is linked; the OAuth tokens stay stateless, but the server now has a database.
- `cookidoo-client`: tokens come from the user's linked account and are refreshed across instances; no login from environment variables.
- `mcp-recipe-tools`: the label language follows the user's linked account.

## Impact

- Code: new `src/accounts/` (storage, encryption) and `src/http/account/` (pages); changes in `src/http/oauth/callback.ts`, `src/cookidoo/auth.ts`, `src/http/app.ts`, `src/config/env.ts` and `api/index.ts`.
- Dependency: a Postgres driver. Hosting: a Neon database in an EU region.
- Docs: README (setup, security model, diagram), `.env.example`, the info page and the skill's setup guide.
