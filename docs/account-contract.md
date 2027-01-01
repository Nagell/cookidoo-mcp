# Contract between the settings page and the server

The settings page (`public/account/`) and the server meet only here. Both sides are tested against these examples. Change this file only together. The login page has its own file, [login-contract.md](login-contract.md).

The changes behind it: `add-login-page` (both pages) and `add-cookidoo-account-linking` (server).

## How a user gets to the page

| Way | Address |
| --- | --- |
| link from the chat | `/account/#t=<ticket>`. The ticket works once and for 15 minutes |
| after a Cookidoo login | `/account/` |
| typed by hand | `/account/` |

The server keeps the user logged in to this page for 15 minutes with a cookie the page cannot read. Use `fetch` with `credentials: "same-origin"`, which is the default.

When the page opens:

1. If the address has `#t=`, remove it from the address bar with `history.replaceState` first, then send it with `POST /account/session`.
2. Otherwise call `GET /account/session`.
3. If the answer is `login_required`, go to `/account/login` with `location.replace()`. The server sends the browser to the login page and afterwards back to `/account/`.

## Requests

All `POST` requests have the header `Content-Type: application/json`.

| Request | Body | Answer `200` |
| --- | --- | --- |
| `GET /account/session` | | the settings, see below |
| `POST /account/session` | `{"ticket": "abc"}` | the settings, see below |
| `POST /account/site` | `{"site": "de-AT"}` | `{"site": "de-AT"}` |
| `POST /account/disconnect` | `{"connection": "c1"}` | `{"cookidoo_key": "revoked"}` |
| `POST /account/delete` | `{"confirm": true}` | `{"cookidoo_key": "expires"}` |
| `POST /account/logout` | `{}` | `{}` |

Two addresses are opened as a page, not with `fetch`:

- `/account/login`: log in to Cookidoo to see the settings
- `/account/login?renew=1`: log in again for the connection with `"current": true`

### The settings

```json
{
  "email": "me@example.com",
  "site": "de-DE",
  "sites": [
    { "id": "de-DE", "name": { "de": "Deutschland", "en": "Germany" } },
    { "id": "de-AT", "name": { "de": "Österreich", "en": "Austria" } }
  ],
  "connections": [
    {
      "id": "c1",
      "name": "Claude",
      "created_at": "2027-01-01T10:00:00Z",
      "last_used_at": "2027-01-01T18:30:00Z",
      "status": "active",
      "current": true
    },
    {
      "id": "c2",
      "name": "Claude Code",
      "created_at": "2026-11-03T09:00:00Z",
      "last_used_at": null,
      "status": "expired",
      "current": false
    }
  ],
  "operator": { "name": "Example Name", "contact": "contact@example.com" },
  "repo_url": "https://github.com/example/cookidoo-mcp"
}
```

| Field | Meaning |
| --- | --- |
| `connections` | the connected AI apps, can be empty. `name` was chosen by the app itself, so show it only as text |
| `last_used_at` | `null` if it was never used |
| `status` | `active`, or `expired` when the Cookidoo login has ended |
| `current` | `true` for the app whose link opened this page, at most one. Only this one can log in again from here. After a login without a link, it is `false` everywhere |

### `cookidoo_key`

What happened to the stored key at Cookidoo, for the message afterwards:

- `revoked`: Cookidoo has cancelled it.
- `expires`: it is deleted here, but at least one key could not be cancelled at Cookidoo. Nobody can read it any more, and it expires there within 30 days.

### Log out, disconnect, delete

| Action | Ends |
| --- | --- |
| log out | only this visit to the settings. All AI apps stay connected |
| disconnect | one AI app. The visit goes on, even if it was the current app |
| delete | all AI apps, the stored data and this visit |

## Errors

Errors have the form `{"error": "<code>"}`:

| Status | `error` | Meaning | What the page does |
| --- | --- | --- | --- |
| 400 | `invalid_input` | something is missing or the country is unknown | show the general message |
| 401 | `login_required` | no valid ticket or the 15 minutes are over | on opening: go to `/account/login`. Later: say that the visit has ended and offer a button to log in again |
| 404 | `not_found` | this connection is already gone | load the settings again |
| 503 | `unavailable` | the server's database does not answer | show the message and offer to try again |

Anything else, no connection or no answer within 30 seconds: show the general message. A failed change must not look as if it had worked, so the page shows the old value again.
