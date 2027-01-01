# Tasks

## 1. Start

- [ ] 1.1 Make a branch from `main` (without write access: in a fork), run `pnpm install` once, and read `design.md`, `texts.md`, the pictures in `preview/`, `docs/login-contract.md` and `docs/account-contract.md`
- [ ] 1.2 Practice server `scripts/pages-mock.mjs` with all addresses and emails from D7, and its `--demo` copy from D7a

## 2. Look

- [ ] 2.1 `public/ui/`: Basecoat 1.5.3, Inter, the Lucide icons in use and their licences
- [ ] 2.2 `theme.css` and `theme.js`: colours, side panel, both widths, light and dark, movement
- [ ] 2.3 `common.js`: language, requests with a time limit, messages

## 3. Login page

- [ ] 3.1 `index.html`: structure, labels, details, `noindex`, `<noscript>` and the form rules from D2
- [ ] 3.2 `login.js`: first request, language switch, country, submit, redirect check and every message

## 4. Settings page

- [ ] 4.1 `index.html`: side panel, three cards, dialogs, `noindex`, `<noscript>`
- [ ] 4.2 `account.js`: ticket, settings, country, log in again, disconnect, delete, log out, back button and every message

## 5. Check

- [ ] 5.1 `test/pages.test.ts`: the pages load nothing from outside, have no inline script or style, the form posts to `/login/session`, every error code from both contracts is handled, and every text exists in both languages
- [ ] 5.2 Every email and address of the practice server in the browser, with no error in the console
- [ ] 5.3 320 px, a normal phone and a desktop, each in light and dark, and once with reduced motion
- [ ] 5.4 Keyboard only, zoom to 200%, and one password manager
- [ ] 5.5 Security checklist D9, point by point; put the result in the pull request
- [ ] 5.6 `pnpm typecheck` and `pnpm test`

## 6. Hand over

- [ ] 6.1 Tick the finished steps in this file. Leave 6.3 open and do not archive the change
- [ ] 6.2 Pull request to `main` as described in [openspec/README.md](../../README.md), with pictures of both pages in light, dark and phone size, and a link to the demo if there is one (plan B in D7a)
- [ ] 6.3 After the merge (Dawid): `/login/` on the live server shows the "no longer valid" message
