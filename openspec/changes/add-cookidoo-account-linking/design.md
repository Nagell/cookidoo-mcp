# Design

## Context

The first change ruled out a database and hosting other people's accounts. This change reverses both.

Measured on 2027-01-01 with real logins through the app client (`mobile-android`):

| Item | Result |
| --- | --- |
| Access token | 12 hours (`expires_in` 43200) |
| Refresh token | opaque, 30 days (introspection: `exp - iat` = 2592000 s) |
| Refresh | returns a new refresh token with a new 30 days (the end moved by 21 s after a 20 s wait) |
| Previous refresh token after a refresh | refused (`invalid_grant`); the new one keeps working |
| Revocation | the refresh token is refused afterwards, but an access token already issued still works until its 12 hours are over |
| Sites | a token from a login for Germany lists recipes on `cookidoo.de` (`de-DE`), `cookidoo.co.uk` (`en-GB`), `cookidoo.at` (`de-AT`) and `cookidoo.ch` (`de-CH`) |
| `cookidoo.de` with `en-GB` | refused with a redirect (307) |
| Introspection | answers the public client |
| Account id | the token response has `sub` and `identity_id` |
| Device login (`device_authorization_endpoint`) | refused: `unauthorized_client`, only DEVICE clients |
| Wrong credentials (invented account) | `POST /login-srv/login` answers 302 back to the login page, `https://eu.login.vorwerk.com/ciam/login`, with `error=invalid_username_password` (and the typed email in `username`, so this address must not be logged) |
| Refresh with an invented token | 400 with `{"error": "invalid_grant"}` |
| Introspection and revocation of an invented token | 200 `{"active": false}` and 200 `OK` |
| `market` in the login of Cookidoo's own pages | `de`, `at`, `ch`, and `gb` for `cookidoo.co.uk` |

Not tested: what a blocked login looks like, what the ID token contains (the code expects the CIAM host as `iss`, `mobile-android` in `aud`, and `email`), whether `sub` is the same at the next login (OpenID Connect requires it) and after a change of email, and creating a recipe on the Austrian and Swiss sites.

From Neon's documentation (read 2027-01-01):

| Item | Free plan |
| --- | --- |
| Pause | after 5 minutes without queries, cannot be turned off |
| Wake-up | automatic on the next query, typically a few hundred milliseconds |
| Limits | 100 compute hours (CU-hours), 1 GB storage and 5 GB traffic per project and month |
| Over the compute or traffic limit | the database stops until the next month; data is not deleted |
| Change history | 6 hours, so deleted rows can be restored for that long |
| Security | TLS is enforced on every Postgres connection |
| Region | Frankfurt (`aws-eu-central-1`) is available |
| Driver | `@neondatabase/serverless` over HTTP; Neon recommends retries with backoff |

## Goals / Non-Goals

Goals: one Cookidoo account per user, no stored password, no password in the chat, tokens the operator cannot read from the database, settings and deletion by the user.

Non-goals: a general user system, choosing who may use the server, protection against an operator who changes the code (see D2).

## Decisions

### D1. Store tokens, never the password

The password is used for one login inside the request and then dropped. Storing it would make a leak far worse, since people reuse passwords.

Vorwerk's own login page would be better still, but the app client only redirects to `com.vorwerk.cookidoo://`, which a browser cannot hand back to us, and the device login is refused.

### D2. The key belongs to the connection, not to the server

On linking, the server makes a random 256-bit key, encrypts the Cookidoo tokens with it (A256GCM through `jose`, with the connection id inside the payload) and stores only the result. The key goes into our authorization code, access token and refresh token, which the AI client keeps. These are encrypted with `AUTH_SECRET`, so the client cannot read the key either. Tickets and the page's session cookie (D7) carry it the same way, for 15 minutes. All of them also name the user id, and every query for a connection checks both, so a mixed-up id never reaches somebody else's row. The cookie of a login that renews a connection (D11) needs the key as well, for 10 minutes. The access token is only signed today and becomes encrypted. The Cookidoo tokens themselves stay in the database, so our tokens grow by only about 100 bytes.

| Who has what | Can read the Cookidoo tokens |
| --- | --- |
| The database or a backup | no |
| The database and every server secret | no |
| The AI client's stored token alone | no |
| The database, the server secrets and a connector token or ticket together | yes, for that connection |
| The running server, during a request | yes, it has to call Cookidoo |

An operator who changes the server code could still capture keys or passwords while requests pass through. No key scheme can prevent that as long as this server makes the calls, and the login page says so.

Consequences:

- The key cannot be recovered. A new sign-in from an AI client always asks for the Cookidoo login and creates a new connection.
- Claude and ChatGPT are separate connections with separate Cookidoo logins. The settings are shared.
- Rotating `AUTH_SECRET` now also ends every connection. The 90-day limit of a sign-in applies to the Cookidoo login as well.

Rejected: one server key for all rows. It is simpler and allows one login for several clients, but the operator could read every token.

### D3. The Cookidoo login identifies the user

Google sign-in only existed to check the allowlist. Without the list, a successful Cookidoo login is proof enough, needs no Google account and saves a step.

The token response carries an account id (`sub`). It is the key of the user's record, because an account id normally survives a change of email. If it does not, the user starts with a new record. The email comes from the ID token, not from the form, and is stored next to it, to show which account is linked and to reach users after an incident. It is updated on every login. If Cookidoo ever sends no email, the typed one is used, because Cookidoo has just accepted it for this account.

What Google also did, and what replaces it:

| Google sign-in | Now |
| --- | --- |
| Kept strangers away from the password form | limits per email, per IP address and for the server (D8) |
| Protected links from the chat | tickets work once and for 15 minutes (D7) |
| Let users back into `/account` | a ticket from the chat, or a Cookidoo login |
| Let the owner choose who may use the server | nothing; everyone with a Cookidoo account can |

### D4. Tables

- `users`: `id` (Cookidoo account id, primary key), `email`, `site`, `created_at`, `updated_at`
- `connections`: `id`, `user_id` (foreign key, `ON DELETE CASCADE`), `client_name`, `tokens` (encrypted), `refresh_expires_at`, `lease_owner`, `lease_until`, `created_at`, `last_used_at`
- `login_attempts`: `id` (so a repeated insert counts once), `email_hash`, `ip_hash`, `at`. Both hashes are keyed hashes. Deleting an account does not remove them, or it would reset the limits.
- `used_tickets`: `id`, `use_id` (so a repeated query recognises its own use), `expires_at`; removed after expiry. Finished logins are remembered here too (D11), and so are authorization codes, by a random id: a code works once. It is marked only after the client, redirect address and PKCE checks, so a stranger who saw a code cannot use it up

A site is a pair of country and locale, because Cookidoo's addresses need both to fit (`cookidoo.de` with `de-DE`, `cookidoo.co.uk` with `en-GB`). Storing them separately would allow pairs that Cookidoo refuses. The site also selects the label language. The list starts with Germany, Austria, Switzerland (German) and the United Kingdom; others are added once login, create and read were tested there. One token works on all four, so the site is a setting of the user and can change without a new login.

A daily job (Vercel cron, `GET /cron/cleanup`, protected by `CRON_SECRET`) deletes attempts older than an hour, expired tickets, connections whose Cookidoo login ended more than 30 days ago, and users without a connection whose record has not changed for an hour, so that it cannot hit somebody who is logging in. Cleaning up only when somebody logs in would keep data forever on a quiet server.

### D5. Waiting for a sleeping database

All queries go through one wrapper:

- One request may wait 15 seconds in total for the database, over all its queries. Only saving refreshed Cookidoo tokens has 15 seconds of its own, because their loss cannot be undone. A query gets up to 4 seconds per attempt and up to 3 attempts with a short, growing, random pause. That is far more than the documented wake-up time.
- The function ends after 60 seconds, and a Cookidoo call may take 20, an image upload 30. A refresh therefore only starts when at least 25 seconds are left, enough for the refresh and for saving; otherwise the tool asks to try again.
- Only connection errors, timeouts, 5xx and transactions that Postgres ended because of another one (deadlock, serialization failure) are retried. Any other SQL error or a 402 (limit reached) is not.
- Every write is safe to repeat: inserts carry an id made by the server, updates set absolute values, and a lease names its owner.
- If the database stays away, the page or tool says that the service is temporarily unavailable. No token is refreshed without a place to save it.
- **An outage must not look like a sign-out.** `/mcp` looks up the connection on every `POST`. If that lookup fails, it answers 503, never 401, and `/token` answers 503 `temporarily_unavailable`, never `invalid_grant`. Otherwise the AI client would drop a working connection, and its key with it.
- If attempts cannot be counted, no login is sent to Cookidoo.
- All steps of a Cookidoo login together may take 35 seconds, and the introspection and a revocation 4 seconds each, so that a login with a sleeping database still ends within the 60 seconds.

### D6. One refresh at a time across instances

The Cookidoo refresh token rotates, so two instances must not refresh with the same one. An instance takes a 60-second lease with one conditional `UPDATE` (free, expired, or already its own). That is the longest a function can run, so a lease never ends while its owner is still working; a refresh and its save can take more than 30 seconds in the worst case. Without the lease, an instance reads the row again for up to 20 seconds and then asks to try again. This is waiting for a working database and does not count toward the 15 seconds in D5. New tokens are saved before they are used.

The order after a refresh: save the new tokens with an end 30 days from now, ask for the exact end, save again. The old refresh token is dead by then, so nothing may stand between the answer and the first save. After a login it is the other way round (ask, then save once), because there the user simply logs in again if something goes wrong. If the database stops answering while a login is saved, its tokens are not revoked either, for the reason below.

The user has to log in again if an instance dies between refresh and save, or if Cookidoo's answer to a refresh is lost after it replaced the token. If the connection was deleted in the meantime, the new token is revoked instead of saved. If the database stops answering during the save, nobody knows whether the tokens were saved, and they are not revoked: either the connection goes on with them, or no copy is left.

`refresh_expires_at` comes from introspection. If that fails, the refresh still counts and the value is set to 30 days from now.

Only `invalid_grant` counts as a refusal. A timeout, a 5xx or a 400 or 401 without this code, for example the page of a proxy or bot check, keeps the stored tokens. After a refusal, the server reads the row once more: if another instance has saved newer tokens, it uses those. Only otherwise is the connection marked as expired.

### D7. Links from the chat to the account page

`account_settings` returns `<BASE_URL>/account/#t=<ticket>`. The ticket is encrypted, valid for 15 minutes and for one use, and holds the user id, the connection id and its key. It sits behind `#`, so browsers do not send it in the address and it does not reach request logs; a small script posts it. The server answers with a sealed session cookie for 15 minutes (`HttpOnly`, `SameSite=Strict`, path `/account`, and `Secure` except on `http://localhost`), which always names the user, and the connection with its key only after a ticket. Logging out deletes this cookie in the browser and nothing else; the AI clients stay connected.

Whoever opens the link first gets in, so the tool text says not to share it. They can change the site, disconnect and delete the stored data, but they see no token, password or recipe.

With a ticket, the page can also:

- log in to Cookidoo again for an expired connection with the same key (login page with the purpose `renew`), so the AI client keeps working without reconnecting. It must be the same Cookidoo account. Tool errors for an expired login carry such a link.
- revoke the Cookidoo token when this connection is disconnected or everything is deleted. Other connections of the user have other keys, so they are only deleted. The server takes the lease first (D6), so that it revokes the newest token. While another instance is refreshing, it only deletes and answers `expires`; that instance then revokes its new token itself. Cookidoo accepts an access token for up to 12 hours after the revocation, but the only copies are deleted with the connection.

Without a ticket (the user typed `/account`), the page goes to `/account/login`, and the server sends the browser to the login page with the purpose `account`. This login counts toward the limits too. The tokens from that login only prove who the user is and are revoked at once. If the account is unknown, the endpoint answers `nothing_stored` and creates nothing. Settings and deletion then work, but the server cannot decrypt the stored tokens of a connection to revoke them. Deleting the row destroys the only copy, which nobody could read, and Cookidoo lets it expire within 30 days. The page points this out and suggests opening it from the chat.

### D8. Login limits

The form is public and could be used to try stolen Cookidoo passwords. Attempts are counted in the database before Cookidoo is contacted: 5 per email and 10 per IP address in 15 minutes, and 100 per hour for the whole server. Successful logins count too. The server-wide limit protects the server from being blocked by Cookidoo, at the price that an attacker can use it up and stop new logins for a while. In the same way, anyone can block new logins for one email address for 15 minutes with 5 attempts. Existing connections keep working in both cases.

Different ways to write one address (upper case, wide letters, spaces around it) count as one. Input without the shape of an email is refused before it is counted.

The IP address is the last entry of `x-forwarded-for`, which Vercel overwrites, so a client cannot choose it. IPv6 addresses are counted per `/64`, because one customer usually has that many.

### D9. Notice and responsibility

The notice and the disclaimer are part of the login and settings pages, in [texts.md](../add-login-page/texts.md). They make promises that this change has to keep: what is stored, where, for how long, that the password is not stored, and that the key covers the whole account but is only used for recipes. Whoever changes one of these facts here also changes the text there.

A disclaimer does not remove the operator's duties for personal data or liability for intent and gross negligence. The text is not legal advice and the owner should have it checked before opening the server.

### D10. Transport

Every hop uses HTTPS or TLS: browser and AI client to Vercel, Vercel to Cookidoo and Neon. This is not end-to-end encryption: the server sees the password for the moment of the login, and the login page does not claim otherwise.

### D11. The endpoints for the two pages

The login page and the settings page are static files in `public/`, made by `add-login-page`. This change only provides the addresses behind them, exactly as in [docs/login-contract.md](../../../docs/login-contract.md) and [docs/account-contract.md](../../../docs/account-contract.md). The server renders no HTML for them, so their look can change without touching it.

- `/authorize` checks the client as today, creates a random id `r`, seals the request into the cookie `login_<r>` (`HttpOnly`, `SameSite=Strict`, path `/login`, 10 minutes) and redirects to `/login/?r=<r>`. One cookie per login keeps two open tabs apart. `/account` uses the same way with the purpose `account` or `renew`.
- `GET` only reads the cookie. It does not touch the database, so the page opens at once even if the database sleeps.
- `POST` needs the cookie, `Content-Type: application/json` and an `Origin` of this server, which other sites cannot send together. A request without them gets 403, 415 or, above 16 KB, 413. After a successful login the cookie is deleted.
- A login works once. Deleting the cookie does not stop a copy of it, so `r` is also marked as used in the database, but only after Cookidoo accepted the login, and in the same transaction that saves it: after a wrong password, the wrong account or a failed save the user can try again. `POST` looks before it contacts Cookidoo, and of two submissions at the same time only one wins. `GET` cannot see this, because it does not ask the database; it only shows the form.
- Each purpose has its own fields in the sealed cookie. One with the purpose `account` or `renew` names no client, so it can never lead to a code.
- A request too long for a cookie (4096 bytes) goes back to the client with `invalid_request`, because browsers would drop the cookie without a word.
- `target` comes from the redirect address. The client's own name is not passed on, because anyone can register with any name.
- The `POST` addresses under `/account/` need the session cookie (except `/account/session` with a ticket), JSON and an `Origin` of this server as well. Disconnecting the connection of the ticket removes its key from the session cookie, and the visit goes on.
- `/account/login?renew=1` only works with the key of the session's connection; otherwise it behaves like `/account/login`.
- `vercel.json` sets the headers of `/login/`, `/account/` and `/ui/`: the Content-Security-Policy from the page's design (D3), `Referrer-Policy: no-referrer` and `X-Content-Type-Options: nosniff`. All addresses behind the pages send `Cache-Control: no-store`.
- The info page at `/` gets the look of the two pages by loading the files in `/ui/`. Its inline CSS goes away.

Today the login code reports wrong credentials and a blocked login with the same error. The contract needs them apart (`invalid_credentials`, `cookidoo_unavailable`), and Cookidoo tells them apart: a refusal carries `error=invalid_username_password` (see Context). Another error code, an error status, a bot check or a further step counts as `cookidoo_unavailable`. The login page again without any code cannot be told apart and counts as `invalid_credentials`.

Until the pages exist, the endpoints are tested with the examples from the contracts.

### D12. Database changes run in the deployment

Table changes are numbered SQL files in the repository. The production build on Vercel applies the missing ones before the new version goes live, each in a transaction, and records them in a `schema_migrations` table. If one fails, the build fails and the old version stays online. Preview builds skip this step, because they have no database.

The old version keeps running until the new one is live, so a migration may only add things the old version can ignore. Removing a column or table takes a second, later deployment.

CI applies all files to an empty Postgres on every pull request, so a broken file is found before the merge.

### D13. ChatGPT

ChatGPT registers with its own callback address, and `/register` answers 400 `invalid_redirect_uri` (checked on 2027-01-01 against our code with both addresses it uses).

- The server accepts `https://chatgpt.com/connector_platform_oauth_redirect` and nothing else on `chatgpt.com`.
- ChatGPT only uses this fixed address if the server names itself in the sign-in answer (`iss`, RFC 9207) and announces that in the metadata. Otherwise it uses a different address per connector. So the server adds both, for every client and also for errors.
- The login page needs no change: it shows `chatgpt.com` as the target by itself.
- The skill is made for Claude, so ChatGPT gets a neutral version of the recipe instructions.

Open until a real test: which ChatGPT plans may use tools that write. OpenAI's developer guide lists Plus and Pro, its help page names only Business, Enterprise and Edu. Developers also report sign-ins that stop after the code was issued; the server log shows whether ChatGPT ever calls `/token`. If ChatGPT still fails for a reason outside this server, the release goes ahead for Claude, and README and info page do not mention ChatGPT.

## Risks / Trade-offs

- **People type a Cookidoo password into a page that is not Vorwerk's.** Browsers may flag it as phishing, more so as it is now the first page of the sign-in.
- **Cloudflare or Vorwerk may block many logins from one server.** The server-wide limit helps; a block would hit every user.
- **Vorwerk's terms** may not allow this, and a public instance is easier to notice than a private one.
- **A new login is needed** after 30 days without use, and at the latest after 90 days (D2).
- **Our refresh tokens are not replaced on use.** OAuth 2.1 asks for that. A stolen one works until the user disconnects the app, for 90 days at most. Strict replacement would force honest users to log in to Cookidoo again whenever their AI client loses one answer, because the key of the connection is inside the token. Accepted for now. If it is added later, the old token should only die when the new one is first used.
- **A sign-in link sent by someone else** could connect the victim's Cookidoo account to the sender's AI client, if that client does not check who started the sign-in. Only Claude's, ChatGPT's and local addresses are allowed as targets, and the login page shows the target, but this rests partly on these clients.
- **Neon's free plan can run out.** 100 compute hours are 400 hours at the smallest size, and a month has about 720. Every request keeps the database awake for 5 more minutes, so steady use, or a stranger sending one login every few minutes, can stop the server for everyone until the next month. Normal use is far below that, so the owner accepts this. An idle AI client costs nothing: `/mcp` answers `GET` and `DELETE` with 405 before it asks the database, because clients would reopen an event stream after every cut and never let the database pause. The compute size is fixed at the minimum.
- **Shared image search.** All users share Openverse's anonymous limit (reported as 200 searches a day). When it is used up, `find_image` fails and recipes still work.
- **No way to block one person** except by changing the code. Accepted by the owner for now.
- **Accounts without a password** (social login, if Cookidoo offers it) cannot be linked.

## Migration

1. Create the database, set the new variables and have the notice checked. **Do this before merging the code:** a merge to `main` deploys to production at once, and the server is open from then on.
2. Merge `add-login-page` first if it is not in `main` yet, then this change. The build creates the tables (D12). Access and refresh tokens from before have no connection, so Claude asks everyone to sign in again.
3. The owner links first and checks a recipe, then the family.
4. Remove the old `COOKIDOO_*`, `ALLOWED_EMAILS` and `GOOGLE_*` variables, and delete the Google OAuth app.

Rollback: redeploy the previous version, which needs the old variables and the Google app, so remove them last.
