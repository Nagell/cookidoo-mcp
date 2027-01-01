# Tasks

## 1. Checks before building

- [ ] 1.1 With two real logins: both return the same `sub`, a revoked refresh token is refused, and it is known whether the previous refresh token works after a refresh
- [ ] 1.2 With the same logins: a token issued for Germany lists recipes on `cookidoo.co.uk` with `en-GB`; otherwise changing the site needs a new login

## 2. Storage

- [ ] 2.1 Create the Neon project in Frankfurt with the compute size fixed at 0.25 CU
- [ ] 2.2 Numbered SQL files and a small script that applies missing ones in the Vercel production build; CI runs them against an empty Postgres
- [ ] 2.3 `DATABASE_URL`, `CRON_SECRET`, `OPERATOR_NAME` and `OPERATOR_CONTACT` in the config; remove the `GOOGLE_*`, `COOKIDOO_*` and `ALLOWED_EMAILS` variables from the code
- [ ] 2.4 Query wrapper with timeouts and retries; tests for a slow first answer, a lost answer after a write, a 402, an outage and the 15-second limit per request
- [ ] 2.5 Store for users, connections, leases, attempts and used tickets; the daily cleanup job in `vercel.json`; an in-memory fake for tests
- [ ] 2.6 Encryption with a key per connection; tests that the database plus all secrets decrypt nothing, and that a swapped row is refused

## 3. Connector tokens

- [ ] 3.1 Connection id and key in code, access and refresh token; encrypt the access token
- [ ] 3.2 Refuse tokens whose connection is gone, and tokens from before this change; 503 instead of 401 or `invalid_grant` when the database is unavailable, with tests

## 4. Cookidoo session per connection

- [ ] 4.1 Split `CiamSession` into login (email and password in, tokens out) and a session over stored tokens
- [ ] 4.2 Refresh under the lease, save before use, record `refresh_expires_at` from introspection
- [ ] 4.3 One client per connection with the user's site and labels; remove the shared store in `api/index.ts`
- [ ] 4.4 Tests: two users never share tokens, two instances refresh once, a 5xx keeps the tokens, a refusal asks for a new login, a slow refresh keeps its lease, a connection deleted during a refresh leaves no token behind

## 5. Pages and tool

- [ ] 5.1 Link page: form, notice, accordion, German and English, security headers
- [ ] 5.2 `/authorize` continues to the link page, then back to Claude; remove `src/auth/google.ts`, the callback route and their tests
- [ ] 5.3 `/account`: entry by ticket or Cookidoo login, site, connections, ticket handling, login again
- [ ] 5.4 Disconnect and delete everything, each with a confirmation step
- [ ] 5.5 `account_settings` tool, and the link in errors for an expired login
- [ ] 5.6 Tests: missing cookie, forged or expired request, used or expired ticket, a different Cookidoo account on login again, all three attempt limits, no password or key in logs or database
- [ ] 5.7 Connect image downloads to the checked address (scan finding s4-5), without a new dependency if possible
- [ ] 5.8 Look at the pages in a real browser, on desktop and phone size

## 6. Docs

- [ ] 6.1 README: setup, diagram, security model, limitations
- [ ] 6.2 `.env.example`, info page and the skill's setup guide; rebuild `skills/cookidoo.skill`
- [ ] 6.3 Remove Google from the purpose of the `connector-auth` spec and from the logging scenario in `mcp-recipe-tools`

## 7. Release

- [ ] 7.1 Typecheck, tests and `openspec validate --all --strict` pass
- [ ] 7.2 The owner has the notice and disclaimer checked and all variables are set; then merge (this deploys), link the owner's account, create and delete a test recipe in both sites from Claude
- [ ] 7.3 Use the connector after the database slept for more than 5 minutes and note the delay
- [ ] 7.4 A second person links an account and sees only their own recipes
- [ ] 7.5 Change the site, disconnect and delete; check that the rows are gone
- [ ] 7.6 After more than a day, record in `design.md` whether the 30 days extend
- [ ] 7.7 Remove the old `COOKIDOO_*`, `ALLOWED_EMAILS` and `GOOGLE_*` variables in Vercel, and delete the Google OAuth app
