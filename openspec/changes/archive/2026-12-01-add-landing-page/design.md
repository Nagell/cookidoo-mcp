# Design

## Decisions

- **Rendered by the server, not a static file.** `public/` is served before the app rewrite, so a static `index.html` would work, but its address would have to be hard-coded or built in the browser. The route renders `config.resource` instead, so every deployment and fork shows its own address with no JavaScript needed for it.
- **`REPO_URL` is required, like `PUBLIC_BASE_URL`.** An optional variable with a default would let a fork keep linking to the original repository and its skill download. A missing value stops startup with "Missing environment variable REPO_URL".
- **Redirect only a plain browser visit.** `GET /mcp` that accepts `text/html`, sends no `Authorization` header and does not ask for `text/event-stream` gets a 302 to `/`. Claude sends `POST`, or `GET` with `text/event-stream`, or a bearer token, so it always reaches the bearer check and its 401 with `WWW-Authenticate: Bearer resource_metadata=…`.
- **Both languages in one page.** The switch sets `data-lang` on `<html>`, and CSS hides the other section. First language: a saved choice (`localStorage`), else German for a German browser and English for any other; without JavaScript the page is German.
- **Plain page.** Inline CSS with `color-scheme: light dark`, no external assets, no tracking; the only script handles the language switch and the copy button. All values written into the HTML are escaped.

## Risks

- The German menu names ("Plugins → Hinzufügen → Plugin hochladen / Eigenen Connector hinzufügen") were written without seeing Claude's German interface; they need one check by the owner.
- The page was checked by tests and a scripted run of the language logic, not in a real browser (Chromium could not start in the build environment).
