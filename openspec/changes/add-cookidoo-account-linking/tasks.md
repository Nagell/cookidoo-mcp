# Tasks

## 1. Checks before building

- [ ] 1.1 With one real login: a revoked refresh token is refused, and the access token size is known
- [ ] 1.2 Claude accepts and sends the larger encrypted access token

## 2. Storage

- [ ] 2.1 Create the Neon project in Frankfurt and the tables with a committed SQL file
- [ ] 2.2 `DATABASE_URL`, `OPERATOR_NAME`, `OPERATOR_CONTACT` and `ALLOWED_EMAILS=*` in the config
- [ ] 2.3 Query wrapper with timeouts and retries; tests for a slow first answer, a lost answer after a write, a 402 and an outage
- [ ] 2.4 Store for users, connections, leases and attempts, with cleanup; an in-memory fake for tests
- [ ] 2.5 Encryption with a key per connection; tests that the database plus all secrets decrypt nothing, and that a swapped row is refused

## 3. Connector tokens

- [ ] 3.1 Connection id and key in code, access and refresh token; encrypt the access token
- [ ] 3.2 Refuse tokens whose connection is gone, and tokens from before this change

## 4. Cookidoo session per connection

- [ ] 4.1 Split `CiamSession` into login (email and password in, tokens out) and a session over stored tokens
- [ ] 4.2 Refresh under the lease, save before use, record `refresh_expires_at` from introspection
- [ ] 4.3 One client per connection with country, locale and labels; remove the shared store in `api/index.ts`
- [ ] 4.4 Tests: two users never share tokens, two instances refresh once, a 5xx keeps the tokens, a refusal asks for a new login

## 5. Pages and tool

- [ ] 5.1 Link page: form, notice, accordion, German and English, security headers
- [ ] 5.2 `/google/callback` continues to the link page, then back to Claude
- [ ] 5.3 `/account`: Google sign-in, language, connections, ticket handling, login again
- [ ] 5.4 Disconnect and delete everything, each with a confirmation step
- [ ] 5.5 `account_settings` tool, and the link in errors for an expired login
- [ ] 5.6 Tests: missing cookie, forged or expired request, foreign ticket, both attempt limits, no password or key in logs or database
- [ ] 5.7 Look at the pages in a real browser, on desktop and phone size

## 6. Docs

- [ ] 6.1 README: setup, diagram, security model, limitations
- [ ] 6.2 `.env.example`, info page and the skill's setup guide; rebuild `skills/cookidoo.skill`

## 7. Release

- [ ] 7.1 Typecheck, tests and `openspec validate --all --strict` pass
- [ ] 7.2 Deploy with the current allowlist, link the owner's account, create and delete a test recipe from Claude
- [ ] 7.3 Use the connector after the database slept for more than 5 minutes and note the delay
- [ ] 7.4 A second person links an account and sees only their own recipes
- [ ] 7.5 Change the language, disconnect and delete; check that the rows are gone
- [ ] 7.6 After more than a day, record in `design.md` whether the 30 days extend
- [ ] 7.7 The owner has the notice and disclaimer checked, then publishes the Google app and sets `ALLOWED_EMAILS=*`
- [ ] 7.8 Remove `COOKIDOO_EMAIL` and `COOKIDOO_PASSWORD`
