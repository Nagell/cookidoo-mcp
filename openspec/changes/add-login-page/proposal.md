# Proposal

## Why

Users will log in to Cookidoo on a page of this server, because an AI client must never see their password. People type a password there, so the page has to look trustworthy, say honestly what happens and work well on a phone.

The server behind it is a separate change, `add-cookidoo-account-linking`. This change is only the page, so that two people can work at the same time.

## What Changes

- A login page at `/login/`: plain HTML, CSS and JavaScript in `public/login/`, in German and English.
- It talks to one address, `/login/session`. What is sent and answered is fixed in [docs/login-contract.md](../../../docs/login-contract.md).
- A small practice server, so that the page can be built and tried without the real server, Cookidoo or a database.

Out of scope: everything behind `/login/session`, the account page, the info page at `/`, `vercel.json` and the deployment.

## Read this first

| File | What it is |
| --- | --- |
| [design.md](design.md) | how the page works and how it should look |
| [docs/login-contract.md](../../../docs/login-contract.md) | what the page sends and gets back |
| [texts.md](texts.md) | all texts in German and English, ready to copy |
| [specs/login-page/spec.md](specs/login-page/spec.md) | what must be true at the end |
| [tasks.md](tasks.md) | the steps |

## Capabilities

### New Capabilities

- `login-page`: the login form, its notice, its states and its look.

### Modified Capabilities

None.

## Impact

- New files only: `public/login/index.html`, `public/login/style.css`, `public/login/login.js`, `scripts/login-mock.mjs`, `test/login-page.test.ts`.
- No existing file is changed, no new dependency and no build step.
- Can be merged before the server change. Until the server is there, the page only shows "Please start again from your AI app".
