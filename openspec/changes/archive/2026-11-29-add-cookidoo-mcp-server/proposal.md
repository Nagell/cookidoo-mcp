# Proposal: add-cookidoo-mcp-server

## Why

We want Claude (Claude Desktop, claude.ai web and the mobile app) to turn recipes found on the web or in photos into **Thermomix TM7 "Created Recipes"** in the user's Cookidoo account, with real guided-cooking settings (time / temperature / speed / reverse) and weighable ingredient chips, so the recipe can be cooked step by step on the TM7.

Today this only works by driving the Cookidoo website in the user's logged-in Chrome (Claude in Chrome + JavaScript in the page). That requires the user's computer to be on, Chrome open and logged in. It does not work from the phone alone.

A small self-hosted remote MCP server removes that dependency: it logs in to Cookidoo on its own (the way the Cookidoo mobile app does), and exposes a few narrow tools to Claude over MCP, protected by OAuth with a Google sign-in allowlist.

The project should be publishable as an open-source repo with a clear README so others can host their own instance for their own account.

## What Changes

- New TypeScript project, deployed on **Vercel** (Hobby plan, personal non-commercial use).
- **Remote MCP server** (Streamable HTTP transport) exposing:
  - `create_recipe` — create a Created Recipe with ingredients, steps (with settings and ingredient chips), device TM7, and optional prep/total time, yield and hints
  - `update_recipe` — replace ingredients and steps of an existing Created Recipe (always together), and/or its tools, times, yield or hints; no renaming
  - `get_recipe` — read one Created Recipe, including its annotations
  - `list_recipes` — list the user's Created Recipes
  - No delete tool, no account/subscription/shopping-list/calendar tools (deliberately small blast radius)
- **Claude writes all step text; the server attaches annotations** (setting and ingredient chips), computes their positions, and fills in the Thermomix symbols in setting labels: U+E003 for reverse and U+E002 for soft stirring (German editor wording, e.g. `20 Min./120°C/\uE003/Stufe \uE002`). Otherwise the server generates no text. Country and locale select only the Cookidoo host and path.
- **Cookidoo client** that authenticates like the mobile app (authorization code + PKCE against Vorwerk's CIAM with email + password → access/refresh token), keeps the token in memory, refreshes or re-logs in when needed, and calls the `created-recipes` endpoints.
- **Stateless OAuth 2.1 authorization server** in the same deployment, compatible with Claude custom connectors (Dynamic Client Registration, PKCE S256), using **Google sign-in** (personal Google accounts) as the identity provider and an **email allowlist from an environment variable**. No database.
- **README** with hosting guide (Vercel, Google OAuth client, env vars, adding the connector in Claude), disclaimer (unofficial, not affiliated with Vorwerk), security notes, known weak spots (the login needs a browser User-Agent to pass Cloudflare; if Vorwerk changes that, login breaks first) and credits for reference projects and vendored code.

## Capabilities

- `cookidoo-client` (new): Cookidoo authentication and Created Recipe API access.
- `mcp-recipe-tools` (new): MCP tools, input schemas, validation, and conversion of structured steps into Cookidoo annotations.
- `connector-auth` (new): OAuth 2.1 endpoints for Claude, Google sign-in, allowlist, stateless tokens.

## Impact

- New public GitHub repo (owner: Dawid). No secrets in the repo; `.env.example` only.
- Secrets live only in Vercel environment variables: Cookidoo email/password, Google OAuth client, signing key, allowlist.
- Depends on an **unofficial, reverse-engineered** Cookidoo API. Vorwerk can change or block it at any time; the login sits behind Cloudflare, which may block logins from data-center IPs. A spike (Phase 0) must prove the login works **from Vercel** before the rest is built.
- Requires an active Cookidoo subscription for more than 10 Created Recipes.

## Out of Scope (for this change)

- Recipe search on the web, recipe conversion logic and image search. These stay in the Claude skill `thermomix-rezepte`; the server only stores what Claude sends.
- Deleting recipes, meal planning, shopping lists, collections.
- Multi-tenant hosting for other people's Cookidoo accounts on one instance (each user hosts their own instance).
- **Modes** (Teig kneten, Anbraten, Dampfgaren, …), **image**, **renaming**, **ingredient and step sections** (groups), and **dedupe** on create.
- Planned follow-up changes:
  1. Modes (incl. Varoma steaming); free chip text (chip text different from the ingredient line) if the spike shows Cookidoo accepts it.
  2. Image upload (Cloudinary signature flow), as the last, separate change.
