# Design

## Context

The first change ruled out a database and hosting other people's accounts. This change reverses both for allowlisted users only.

Measured on 2027-01-01 with a real login through the app client (`mobile-android`):

| Item | Result |
| --- | --- |
| Access token | 12 hours (`expires_in` 43200) |
| Refresh token | opaque, 30 days (introspection: `exp - iat` = 2592000 s) |
| Refresh | works, and returns a new refresh token |
| Introspection and revocation | both answer 200 to the public client |
| Device login (`device_authorization_endpoint`) | refused: `unauthorized_client`, only DEVICE clients |

Not known: whether a refresh starts a new 30 days or keeps the first end date. The test refreshed right after the login, so the two cannot be told apart. Also not checked: that a revoked token is really refused.

## Goals / Non-Goals

Goals: one Cookidoo account per allowed user, no stored password, no password in the chat, deletion by the user.

Non-goals: public sign-up, a general user system, sharing one Cookidoo account between users on purpose.

## Decisions

### D1. Store tokens, never the password

The password is used for one login inside the request and then dropped. 30 days is long enough that linking again is rare. Storing the password would avoid that but would make a leak far worse, since people reuse passwords.

Vorwerk's own login page would be better still, but the app client only redirects to `com.vorwerk.cookidoo://`, which a browser cannot hand back to us, and the device login is refused.

### D2. Link inside the OAuth flow

`/google/callback` checks the allowlist as today, then looks up the account. Linked: issue the code. Not linked: seal Claude's pending request and the verified email into a short-lived token, and redirect to `/account/link`. A successful link issues the code and returns to Claude. Claude notices nothing except a longer sign-in.

### D3. An expired link does not sign the user out of the connector

When Cookidoo refuses the refresh token, the tool returns an error with the `/account` address. The user signs in there with Google, links again and repeats the request. Answering 401 instead would make the client restart its own sign-in, which depends on how each client handles it.

### D4. Neon Postgres

One table, one row per user. Neon's free plan pauses an idle database and wakes it on the next query, so it does not need a manual restart as a paused Supabase project does (to be confirmed on the current plan page before setup). Redis would also fit, but the refresh lease (D5) is simplest as one conditional `UPDATE`.

Table `cookidoo_accounts`: `email` (primary key, lower case), `tokens` (encrypted), `country`, `locale`, `refresh_expires_at`, `lease_until`, `created_at`, `updated_at`.

### D5. One refresh at a time across instances

The refresh token rotates, so two instances must not refresh with the same one. An instance takes a lease with `UPDATE … SET lease_until = now() + 30 s WHERE email = $1 AND (lease_until IS NULL OR lease_until < now()) RETURNING tokens`. Without the lease it waits briefly and reads the row again. New tokens are written before they are used. If an instance dies between refresh and write, the link is lost and the user links again.

A timeout or 5xx from Cookidoo keeps the stored tokens, as today. Only a refusal marks the link as expired.

### D6. Encryption with its own key

Tokens are stored as JWE (A256GCM, through `jose`) under `CREDENTIALS_KEY`, checked like `AUTH_SECRET`. A separate key means that rotating `AUTH_SECRET` signs everyone out without destroying the links. The email is inside the encrypted payload and compared on read, so a row copied to another user is refused.

This protects a leaked database or backup. It does not protect against someone who controls the Vercel project, and the page does not claim that it does.

### D7. The form

- Only reachable with the sealed token from a fresh Google sign-in and the matching cookie, so strangers cannot use it to try passwords.
- At most 5 attempts per user in 15 minutes, in memory per instance, like the existing limiter.
- `Cache-Control: no-store`, a CSP without third-party content, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`.
- States clearly that it is unofficial and not a Vorwerk page.
- Visible sentence: "We use your password once to sign in and do not store it. We store an encrypted access key for your Cookidoo account until you disconnect." Accordion: what is stored, where, for how long, who runs the server, how to delete it.
- German and English, in the style of the info page.

## Risks / Trade-offs

- **People type a Cookidoo password into a page that is not Vorwerk's.** Limited by the allowlist, the wording and never storing it. Browsers may still flag such a page as phishing.
- **The 30 days may not extend** → the user links again about monthly. The stored `refresh_expires_at` shows which it is after the first real refresh.
- **Cloudflare may block logins for many users from one server** → there is one login per link instead of one per cold start, so fewer than today.
- **Accounts without a password** (social login, if Cookidoo offers it) cannot be linked.
- **Vorwerk's terms** may not allow this. The README disclaimer stays.
- **The owner can technically read tokens.** The accordion says so.

## Migration

1. Create the database, set `DATABASE_URL` and `CREDENTIALS_KEY` in Vercel.
2. Deploy. Existing connectors stay signed in; the first tool call returns the `/account` address.
3. The owner links first and checks a recipe, then tells the others.
4. Remove `COOKIDOO_EMAIL` and `COOKIDOO_PASSWORD`.

Rollback: redeploy the previous version, which needs the two old variables, so remove them only after step 3.
