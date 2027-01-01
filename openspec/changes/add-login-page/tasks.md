# Tasks

## 1. Start

- [ ] 1.1 Make a branch from `main`, run `pnpm install` once, and read `design.md`, `docs/login-contract.md` and `texts.md`
- [ ] 1.2 Practice server `scripts/login-mock.mjs` with all addresses and emails from D7

## 2. Page

- [ ] 2.1 `index.html`: structure, labels, details, `noindex`, `<noscript>` and the form rules from D2
- [ ] 2.2 `login.js`: first request, language switch, country, submit, redirect check and every message
- [ ] 2.3 `style.css`: all states from D4 in light and dark, and the shared classes from D5

## 3. Check

- [ ] 3.1 `test/login-page.test.ts`: the page loads nothing from outside, has no inline script or style, the form posts to `/login/session`, and every error code from `docs/login-contract.md` has a text in both languages
- [ ] 3.2 Every email and address of the practice server in the browser, with no error in the console
- [ ] 3.3 320 px, a normal phone and a desktop, each in light and dark
- [ ] 3.4 Keyboard only, zoom to 200%, and one password manager
- [ ] 3.5 `pnpm typecheck` and `pnpm test`
- [ ] 3.6 Pull request with screenshots of all states. Commit titles look like `feat: add the login page`; a check refuses others
- [ ] 3.7 After the merge, open `/login/` on the live server: it shows the "no longer valid" message
