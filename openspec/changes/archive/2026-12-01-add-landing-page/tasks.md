# Tasks

## 1. Page and redirect (PR #6)

- [x] 1.1 `GET /` renders the info page with `config.resource` as the address, German and English
- [x] 1.2 Redirect a plain browser `GET /mcp` to `/`; Claude's requests keep the 401 with the sign-in hint
- [x] 1.3 `REPO_URL` required in `loadAuthConfig`; repository and skill links built from it; set in Vercel production; `.env.example` and README updated
- [x] 1.4 Tests: page content and links, escaping, missing `REPO_URL`, the redirect, and five Claude-style requests that still get 401
- [x] 1.5 `connector-auth` spec: "Browser visit" scenario

## 2. Layout and language switch (PR #7)

- [x] 2.1 Centered card, numbered steps, address field with copy button, light and dark mode
- [x] 2.2 Deutsch / English pills that show one section and hide the other; browser language picks the first, a choice is remembered, German without JavaScript
- [x] 2.3 Script syntax checked and the language choice run in a scripted check (German browser, English browser, saved choice, click)

## Follow-up

- Owner opens the address and `…/mcp` in a browser on phone and laptop, and checks the German menu names
