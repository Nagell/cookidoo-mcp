# Tasks

## 1. Storage

- [ ] 1.1 Confirm Neon's current free plan (pausing, EU region), create the database and the `cookidoo_accounts` table with a committed SQL file
- [ ] 1.2 `DATABASE_URL` and `CREDENTIALS_KEY` in `loadAuthConfig`, with the same strength check as `AUTH_SECRET`
- [ ] 1.3 Account store: read, save, delete, refresh lease, cleanup of expired rows; an in-memory fake for tests
- [ ] 1.4 Encryption bound to the email; tests for a swapped row, a wrong key and a rotated `AUTH_SECRET`

## 2. Cookidoo session per user

- [ ] 2.1 Split `CiamSession` into login (email and password in, tokens out) and a session over stored tokens
- [ ] 2.2 Refresh under the lease, save before use, record `refresh_expires_at` from introspection
- [ ] 2.3 One client per user with their country, locale and labels; remove the shared store in `api/index.ts`
- [ ] 2.4 Errors with the `/account` address for a missing or expired link
- [ ] 2.5 Tests: two users never share tokens, two instances refresh once, a 5xx keeps the tokens, a refusal asks for a new link

## 3. Pages

- [ ] 3.1 `/account/link`: form, notice, accordion, German and English, security headers
- [ ] 3.2 `/google/callback` continues to the link page when no account is linked, then back to Claude
- [ ] 3.3 `/account`: own Google sign-in, status, link again, disconnect with revocation and deletion
- [ ] 3.4 Attempt limit; tests for a missing cookie, a forged or expired request, wrong credentials, and no password in logs or database

## 4. Docs

- [ ] 4.1 README: setup, diagram, security model (no longer "no database"), limitations
- [ ] 4.2 `.env.example`, info page and the skill's setup guide; rebuild `skills/cookidoo.skill`

## 5. Release

- [ ] 5.1 Typecheck, tests and `openspec validate --all --strict` pass
- [ ] 5.2 Set the variables, deploy, link the owner's account, create and delete a test recipe from Claude
- [ ] 5.3 A second person links an account and sees only their own recipes
- [ ] 5.4 Disconnect, then check that the row is gone and the revoked refresh token is refused
- [ ] 5.5 After more than a day, compare `refresh_expires_at` with the link date and record in `design.md` whether the 30 days extend
- [ ] 5.6 Remove `COOKIDOO_EMAIL` and `COOKIDOO_PASSWORD`
