# Proposal

## Why

Users will log in to Cookidoo on a page of this server, because an AI client must never see their password. People type a password there, so the page has to look trustworthy, say honestly what happens and work well on a phone. Afterwards they need a place to change their country, disconnect an AI app, delete their data and log out.

The server behind it is a separate change, `add-cookidoo-account-linking`. This change is only the pages, so that two people can work at the same time.

## What Changes

- A login page at `/login/` and a settings page at `/account/`: plain HTML, CSS and JavaScript in `public/`, in German and English.
- A shared look in `public/ui/`: a side panel with the content in the middle, icons and small animations. It is based on [Basecoat](https://basecoatui.com), a small CSS framework, and related to [dawidnitka.com](https://dawidnitka.com).
- Logging out of the settings page.
- The pages only talk to the addresses in [docs/login-contract.md](../../../docs/login-contract.md) and [docs/account-contract.md](../../../docs/account-contract.md).
- A small practice server, so that the pages can be built and tried without the real server, Cookidoo or a database, and a demo copy that can be shared as a link.

Out of scope: everything behind these addresses, the info page at `/` (the server change gives it the new look), `vercel.json` and the deployment.

## Read this first

| File | What it is |
| --- | --- |
| [design.md](design.md) | how the pages work and how they should look |
| [preview/](preview/) | pictures of a quick mockup: the direction, not a template to copy exactly |
| [docs/login-contract.md](../../../docs/login-contract.md) | what the login page sends and gets back |
| [docs/account-contract.md](../../../docs/account-contract.md) | the same for the settings page |
| [texts.md](texts.md) | all texts in German and English, ready to copy |
| [specs/](specs/) | what must be true at the end |
| [tasks.md](tasks.md) | the steps |

## Capabilities

### New Capabilities

- `login-page`: the login form, its notice, its states and its look.
- `settings-page`: country, connected apps, deletion and logging out.

### Modified Capabilities

None.

## Impact

- New files only: `public/ui/`, `public/login/`, `public/account/`, `scripts/pages-mock.mjs`, `scripts/pages-answers.mjs` and `test/pages.test.ts`.
- No existing file is changed, no new npm dependency and no build step. The CSS framework, the font and the icons are files in `public/ui/`.
- Can be merged before the server change. Until the server is there, the login page only shows "Please start again from your AI app" and the settings page that something did not work.
