# Tasks

## 1. Checks before building

- [x] 1.1 Real logins: a refresh starts a new 30 days, the previous refresh token is refused, revocation works for the refresh token (results in `design.md`)
- [x] 1.2 One token lists recipes on the German, Austrian, Swiss and British site

## 2. Storage

- [x] 2.1 Neon project in Frankfurt with the compute size fixed at 0.25 CU, connected to Production in Vercel
- [x] 2.2 Numbered SQL files and a small script that applies missing ones in the Vercel production build; CI runs them against an empty Postgres
- [x] 2.3 `DATABASE_URL`, `CRON_SECRET`, `OPERATOR_NAME` and `OPERATOR_CONTACT` in the config; remove the `GOOGLE_*`, `COOKIDOO_*` and `ALLOWED_EMAILS` variables from the code
- [x] 2.4 Query wrapper with timeouts and retries; tests for a slow first answer, a lost answer after a write, a 402, an outage and the 15-second limit per request
- [x] 2.5 Store for users, connections, leases, attempts and used tickets; the daily cleanup job in `vercel.json`; an in-memory fake for tests
- [x] 2.6 Encryption with a key per connection; tests that the database plus all secrets decrypt nothing, and that a swapped row is refused

## 3. Connector tokens

- [x] 3.1 Connection id and key in code, access and refresh token; encrypt the access token
- [x] 3.2 Refuse tokens whose connection is gone, and tokens from before this change; 503 instead of 401 or `invalid_grant` when the database is unavailable, with tests
- [x] 3.3 ChatGPT (D13): accept its callback address, add `iss` and the metadata field, with tests

## 4. Cookidoo session per connection

- [x] 4.1 Split `CiamSession` into login (email and password in, tokens out) and a session over stored tokens; find out with an invented email what Cookidoo answers to wrong credentials, and tell that apart from a blocked login
- [x] 4.2 Refresh under the lease, save before use, record `refresh_expires_at` from introspection
- [x] 4.3 One client per connection with the user's site and labels; remove the shared store in `api/index.ts`
- [x] 4.4 Tests: two users never share tokens, two instances refresh once, a 5xx keeps the tokens, a refusal asks for a new login unless newer tokens were saved, a slow refresh keeps its lease, a connection deleted during a refresh leaves no token behind

## 5. Login endpoint, account page and tool

- [x] 5.1 `/login/session` with a test for every answer in `docs/login-contract.md`; headers for `/login/`, `/account/` and `/ui/` in `vercel.json`
- [x] 5.2 `/authorize` continues to `/login/?r=<id>`, then back to Claude; remove `src/auth/google.ts`, the callback route and their tests
- [x] 5.3 The addresses behind the settings page with a test for every answer in `docs/account-contract.md`: entry by ticket or Cookidoo login, site, connections, login again, logging out
- [x] 5.4 Disconnect and delete everything, with `cookidoo_key` in the answer
- [x] 5.5 `account_settings` tool, and the link in errors for an expired login
- [x] 5.6 Tests: missing cookie, foreign `Origin`, two tabs, forged or expired request, used or expired ticket, a different Cookidoo account on login again, all three attempt limits, a change after logging out, no password or key in logs or database
- [x] 5.7 Connect image downloads to the checked address (scan finding s4-5), without a new dependency if possible
- [ ] 5.8 Info page at `/` in the new look with the files in `/ui/` (needs `add-login-page`), checked on desktop and phone size
- [ ] 5.9 When `add-login-page` is merged: run both real pages against this server with a simulated Cookidoo: all three login purposes and every action on the settings page
- [x] 5.10 Findings of the review: 405 for `GET` and `DELETE` on `/mcp`, limits for images and recipes, only `invalid_grant` ends a login, a login is used up only when it is saved, codes work once, deadlocks are repeated, one count per email address

## 6. Docs

- [x] 6.1 README: setup, diagram, security model, limitations
- [x] 6.2 `.env.example`, info page and the skill's setup guide; rebuild `skills/cookidoo.skill`
- [x] 6.3 Neutral recipe instructions for ChatGPT
- [x] 6.4 Remove Google from the purpose of the `connector-auth` spec and from the logging scenario in `mcp-recipe-tools`

## 7. Release

- [ ] 7.1 `add-login-page` is merged; typecheck, tests and `openspec validate --all --strict` pass
- [ ] 7.2 The owner has the texts of both pages checked, they still match what is stored, and all variables are set; then merge (this deploys), link the owner's account, create and delete a test recipe on all four sites from Claude
- [ ] 7.3 Use the connector after the database slept for more than 5 minutes and note the delay
- [ ] 7.4 Check in Claude that a 503 from `/mcp` does not end the connection
- [ ] 7.5 A second person links an account and sees only their own recipes
- [ ] 7.6 Change the site, log out (Claude keeps working), disconnect and delete; check that the rows are gone
- [ ] 7.7 Log in a second time and check that the same user record is found
- [ ] 7.8 Ask Bene to add the connector in ChatGPT, with screenshots just for us or checked by his coding agent: sign in, list, create with a picture, change and delete a recipe. Only if it works, add a few simple steps and the tested plan to README and info page, without pictures and easy to follow for people who are not technical
- [ ] 7.9 Remove the old `COOKIDOO_*`, `ALLOWED_EMAILS` and `GOOGLE_*` variables in Vercel, and delete the Google OAuth app
