# Proposal

Recorded after the fact: the owner skipped the planning step for this small change, and this folder describes what was built (PRs #6 and #7).

## Why

People who get the server address (family, friends) often open it in a browser first. The bare domain answered `Not found` and the `/mcp` address answered `{"error":"invalid_token"}`, which looks broken and says nothing about what to do.

## What Changes

- `GET /` serves a short page, rendered by the server: what the server is (a Claude connector for Cookidoo, not a website), the server address to paste into Claude with a copy button, the four quick-start steps, a note that only allowed Google accounts can sign in, and links to the skill download and the repository.
- German and English in one page, as a centered card with a Deutsch / English switch that shows one and hides the other without a reload.
- A browser opening `/mcp` is redirected to `/`; Claude's requests still get the 401 with the sign-in hint.
- No hard-coded addresses: the page shows `PUBLIC_BASE_URL` + `/mcp`, and the repository and skill links come from the new required `REPO_URL` variable.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `connector-auth`: the discovery requirement gets a "Browser visit" scenario next to "Unauthenticated MCP request".

## Impact

- Code: `src/http/landing.ts` (page, route, browser redirect), `src/http/app.ts` (wiring), `src/config/env.ts` (`REPO_URL`), tests in `src/http/landing.test.ts`.
- Config: `REPO_URL` is required; it is set in Vercel production, and `.env.example` and the README setup commands list it.
- No change to the MCP tools, the OAuth endpoints or the Cookidoo calls.
