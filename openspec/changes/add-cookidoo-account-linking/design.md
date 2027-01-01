# Design

## Context

The first change ruled out a database and hosting other people's accounts. This change reverses both.

Measured on 2027-01-01 with a real login through the app client (`mobile-android`):

| Item | Result |
| --- | --- |
| Access token | 12 hours (`expires_in` 43200) |
| Refresh token | opaque, 30 days (introspection: `exp - iat` = 2592000 s) |
| Refresh | works, and returns a new refresh token |
| Introspection and revocation | both answer 200 to the public client |
| Account id | the token response has `sub` and `identity_id` |
| Device login (`device_authorization_endpoint`) | refused: `unauthorized_client`, only DEVICE clients |

Not known: whether a refresh starts a new 30 days or keeps the first end date, and whether a revoked token is really refused. Both are tasks.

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

On linking, the server makes a random 256-bit key, encrypts the Cookidoo tokens with it (A256GCM through `jose`, with the connection id inside the payload) and stores only the result. The key goes into our authorization code, access token and refresh token, which the AI client keeps. These are encrypted with `AUTH_SECRET`, so the client cannot read the key either. The access token is only signed today and becomes encrypted.

| Who has what | Can read the Cookidoo tokens |
| --- | --- |
| The database or a backup | no |
| The database and every server secret | no |
| The AI client's stored token alone | no |
| The running server, during a request | yes, it has to call Cookidoo |

An operator who changes the server code could still capture keys or passwords while requests pass through. No key scheme can prevent that as long as this server makes the calls, and the page says so.

Consequences:

- The key cannot be recovered. A new sign-in from an AI client always asks for the Cookidoo login and creates a new connection.
- Claude and ChatGPT are separate connections with separate Cookidoo logins. The settings are shared.
- Rotating `AUTH_SECRET` now also ends every connection. The 90-day limit of a sign-in applies to the Cookidoo login as well.

Rejected: one server key for all rows. It is simpler and allows one login for several clients, but the operator could read every token.

### D3. The Cookidoo login identifies the user

Google sign-in only existed to check the allowlist. Without the list, a successful Cookidoo login is proof enough, needs no Google account and saves a step.

The token response carries an account id (`sub`). It is the key of the user's record, because it should stay the same when someone changes their Cookidoo email (to be confirmed with two logins). The email is stored next to it, to show which account is linked and to reach users after an incident. It is updated on every login.

What Google also did, and what replaces it:

| Google sign-in | Now |
| --- | --- |
| Kept strangers away from the password form | limits per email, per IP address and for the server (D8) |
| Protected links from the chat | tickets work once and for 15 minutes (D7) |
| Let users back into `/account` | a ticket from the chat, or a Cookidoo login |
| Let the owner choose who may use the server | nothing; everyone with a Cookidoo account can |

### D4. Tables

- `users`: `id` (Cookidoo account id, primary key), `email`, `locale`, `created_at`, `updated_at`
- `connections`: `id`, `user_id` (foreign key, `ON DELETE CASCADE`), `client_name`, `tokens` (encrypted), `country`, `refresh_expires_at`, `lease_owner`, `lease_until`, `created_at`, `last_used_at`
- `login_attempts`: `email_hash`, `ip_hash`, `at`. Both are keyed hashes, and rows older than an hour are removed. Deleting an account does not remove them earlier, or it would reset the limits.
- `used_tickets`: `id`, `expires_at`; removed after expiry

The country belongs to the connection because it selects the Cookidoo site of the login. The language can change at any time.

### D5. Waiting for a sleeping database

All queries go through one wrapper:

- A query gets 5 seconds per attempt and up to 3 attempts with a short, growing, random pause, 15 seconds at most in total. That is far more than the documented wake-up time and leaves room in the function's 60 seconds.
- Only connection errors, timeouts and 5xx are retried. An SQL error or a 402 (limit reached) is not.
- Every write is safe to repeat: inserts carry an id made by the server, updates set absolute values, and a lease names its owner.
- If the database stays away, the page or tool says that the service is temporarily unavailable. The user is not told to log in again, and no token is refreshed without a place to save it.

### D6. One refresh at a time across instances

The Cookidoo refresh token rotates, so two instances must not refresh with the same one. An instance takes a 30-second lease with one conditional `UPDATE` (free, expired, or already its own). Without the lease it waits briefly and reads the row again. New tokens are saved before they are used. If an instance dies between refresh and save, the user logs in again.

A timeout or 5xx from Cookidoo keeps the stored tokens. Only a refusal marks the connection as expired.

### D7. Links from the chat to the account page

`account_settings` returns `<BASE_URL>/account#t=<ticket>`. The ticket is encrypted, valid for 15 minutes and for one use, and holds the connection id and its key. It sits behind `#`, so browsers do not send it in the address and it does not reach request logs; a small script posts it. The server answers with a sealed session cookie for 15 minutes.

Whoever opens the link first gets in, so the tool text says not to share it. They can change the language, disconnect and delete the stored data, but they see no token, password or recipe.

With a ticket, the page can also:

- log in to Cookidoo again for an expired connection with the same key, so the AI client keeps working without reconnecting. It must be the same Cookidoo account. Tool errors for an expired login carry such a link.
- revoke the Cookidoo token on disconnect.

Without a ticket (the user typed `/account`), the page asks for the Cookidoo login. The tokens from that login only prove who the user is and are revoked at once. Settings and deletion then work, but the server cannot decrypt the stored tokens of a connection to revoke them. Deleting the row destroys the only copy, which nobody could read, and Cookidoo lets it expire within 30 days. The page points this out and suggests opening it from the chat.

### D8. Login limits

The form is public and could be used to try stolen Cookidoo passwords. Attempts are counted in the database before Cookidoo is contacted: 5 per email and 10 per IP address in 15 minutes, and 100 per hour for the whole server. The server-wide limit protects the server from being blocked by Cookidoo, at the price that an attacker can use it up and stop new logins for a while. Existing connections keep working.

### D9. Notice and responsibility

Visible above the button: "Unofficial, not from Vorwerk. We use your password once to log in and do not store it. We store an encrypted key to your Cookidoo account. Your AI can create, change and delete your own recipes with it."

Accordion: what is stored (Cookidoo email and account id, language, country, encrypted tokens, times), where (Neon, Frankfurt), who processes it (Vercel, Neon), encryption in transit and of the stored tokens, that the operator cannot read the stored tokens but runs the server that uses them, how long, how to delete (deleted rows leave Neon's history after 6 hours), who the operator is and how to reach them, and the disclaimer: a free private project without warranty, and the operator takes no responsibility for what the AI does in the account.

The wording says "as far as the law allows". A disclaimer does not remove the operator's duties for personal data or liability for intent and gross negligence. The text is not legal advice and the owner should have it checked before opening the server.

### D10. Transport

Every hop uses HTTPS or TLS: browser and AI client to Vercel, Vercel to Cookidoo and Neon. This is not end-to-end encryption: the server sees the password for the moment of the login, and the page does not claim otherwise.

### D11. The form

- `/authorize` checks the client as today, seals the request and sends the browser to the form. Submitting needs that sealed request and the matching cookie.
- `Cache-Control: no-store`, a CSP without third-party content, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`.
- German and English, in the style of the info page.

## Risks / Trade-offs

- **People type a Cookidoo password into a page that is not Vorwerk's.** Browsers may flag it as phishing, more so as it is now the first thing a visitor of the sign-in sees.
- **Cloudflare or Vorwerk may block many logins from one server.** The server-wide limit helps; a block would hit every user.
- **Vorwerk's terms** may not allow this, and a public instance is easier to notice than a private one.
- **The 30 days may not extend** → a login about once a month.
- **The larger access token** has to fit into request headers. The key adds about 50 bytes before encryption.
- **Free plan limits** could stop the server late in a busy month.
- **Accounts without a password** (social login, if Cookidoo offers it) cannot be linked.

## Migration

1. Create the database, set the new variables and have the notice checked. The server is open from the first deploy.
2. Deploy. Access and refresh tokens from before have no connection, so Claude asks everyone to sign in again.
3. The owner links first and checks a recipe, then the family.
4. Remove `COOKIDOO_EMAIL`, `COOKIDOO_PASSWORD`, `ALLOWED_EMAILS` and the Google variables, and delete the Google OAuth app.

Rollback: redeploy the previous version, which needs the old variables and the Google app, so remove them last.
