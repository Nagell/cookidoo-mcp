# Contract between the login page and the server

The login page (`public/login/`) and the server meet only here. Both sides are tested against these examples. Change this file only together. The settings page has its own file, [account-contract.md](account-contract.md).

The changes behind it: `add-login-page` (both pages) and `add-cookidoo-account-linking` (server).

## How a user gets to the page

The server sends the browser to `/login/?r=<id>` and sets a cookie the page cannot read. The page never needs to understand `r`. It sends its query string unchanged to the one address it uses:

`/login/session` + `location.search`

The cookie travels along by itself. Use `fetch` with `credentials: "same-origin"`, which is the default.

## 1. When the page opens: `GET /login/session?r=<id>`

Answer `200`:

```json
{
  "purpose": "connect",
  "target": { "kind": "web", "host": "claude.ai" },
  "email": null,
  "site": null,
  "sites": [
    { "id": "de-DE", "name": { "de": "Deutschland", "en": "Germany" } },
    { "id": "de-AT", "name": { "de": "Österreich", "en": "Austria" } },
    { "id": "de-CH", "name": { "de": "Schweiz", "en": "Switzerland" } },
    { "id": "en-GB", "name": { "de": "Vereinigtes Königreich", "en": "United Kingdom" } }
  ],
  "operator": { "name": "Example Name", "contact": "contact@example.com" },
  "repo_url": "https://github.com/example/cookidoo-mcp"
}
```

| Field | Meaning |
| --- | --- |
| `purpose` | `connect`: first login from an AI app. `renew`: the login of an existing connection has ended. `account`: the user wants to open their settings. Decides the heading and the button text |
| `target` | where the user goes afterwards. `kind` is `web` (with `host`), `local` (an app on this computer, `host` is `null`) or `account` (the settings page, `host` is `null`) |
| `email` | fills in the email field, or `null` |
| `site` | the country to preselect, or `null`. With `null`, the page picks the one that fits the browser language, otherwise the first |
| `sites` | the countries to offer, in this order. More can be added later without changing the page |
| `operator`, `repo_url` | shown in the details |

Any other answer means that there is nothing to log in to: `410` with `{"error": "request_expired"}`, and also `404` or text that is not JSON.

## 2. When the user submits: `POST /login/session?r=<id>`

Header `Content-Type: application/json`, body:

```json
{ "email": "me@example.com", "password": "secret", "site": "de-DE" }
```

Send the password exactly as typed, without trimming it. Spaces around the email may be removed.

Answer `200`:

```json
{ "redirect": "https://claude.ai/api/mcp/auth_callback?code=abc&state=xyz" }
```

The page then goes to that address with `location.replace()`, but only if it is allowed. Take it apart with `new URL(redirect, location.origin)` and look at the parts. Comparing the start of the text is not enough, because `http://localhost.example.com` also starts with `http://localhost`. Allowed are:

- the protocol `https:`
- the protocol `http:` with the host name `localhost`, `127.0.0.1` or `[::1]`
- an address on this server itself

Errors have the form `{"error": "<code>"}`:

| Status | `error` | Meaning | What the page does |
| --- | --- | --- | --- |
| 400 | `invalid_input` | a field is missing, the email does not look like one or the country is unknown | show the message, keep the form |
| 401 | `invalid_credentials` | Cookidoo refused email or password | message, keep the email, empty the password and put the cursor there |
| 404 | `nothing_stored` | only for `account`: no data is stored for this account | replace the form with the message |
| 409 | `different_account` | only for `renew`: this is another Cookidoo account | message, keep the form |
| 410 | `request_expired` | the login took too long or was already used | replace the form with the message |
| 429 | `too_many_attempts` | also has `retry_after_s`, a number of seconds | message with the time in minutes, rounded up |
| 502 | `cookidoo_unavailable` | Cookidoo does not answer or blocks the login | message, keep the form |
| 503 | `unavailable` | the server's database does not answer | message, keep the form |

Anything else, no connection or no answer within 70 seconds: show the general message and keep the form.

A login usually takes a few seconds, but can take up to a minute. The page must not send it twice.
