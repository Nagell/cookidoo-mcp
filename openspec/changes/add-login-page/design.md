# Design

## Context

You need an editor, a browser and Node.js 22. You do not need a Cookidoo account, a database, Vercel or any knowledge of the server. No framework and no build step: three files that the browser loads as they are.

The info page at `/` is the closest relative. Open the [live page](https://cookidoo-kerngesund-mcp.vercel.app/) to see the look; its CSS is in `src/http/landing.ts`.

## Goals / Non-Goals

Goals: a page people trust with a password, that is clear on a phone and easy to restyle.

Non-goals: looking like Cookidoo or Vorwerk, a design system, support for browsers without JavaScript.

## Decisions

### D1. Who owns which file

| This change | The server change |
| --- | --- |
| `public/login/index.html`, `style.css`, `login.js` | everything in `src/` and `api/` |
| `scripts/login-mock.mjs` | `vercel.json`, `package.json`, database, docs |
| `test/login-page.test.ts` | its own tests |

`docs/login-contract.md` belongs to both. Nobody changes it alone.

No other file is on both sides, so the two branches cannot conflict. Keep tests and notes out of `public/`, because everything in there is public.

### D2. How the page works

1. On load, `login.js` calls `GET /login/session` and fills the page: heading, countries, target and operator. Until then the form is visible but disabled.
2. On submit, it stops the normal form submission, disables the form and calls `POST /login/session`.
3. On success it goes to `redirect`. Otherwise it shows the message from [texts.md](texts.md).

Rules that protect the password:

- The form has `method="post"` and `action="/login/session"`. If the script ever fails, the browser then does not put the password into the address bar.
- Never write the password to the console, the address, `localStorage` or anywhere else.
- Put text from the server into the page with `textContent`, never with `innerHTML`.
- Only build a link from `repo_url` if it starts with `https://`. Show `contact` as plain text, or as a `mailto:` link if it contains `@`.

### D3. Nothing from outside, nothing inline

The server will send this rule (Content-Security-Policy), and the practice server sends it too, so that mistakes show up at once:

`default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`

This means: no Google Fonts, no icon library, no analytics, no `<style>` or `<script>` blocks with content, no `style="..."` and no `onclick="..."`. Icons are SVG files in `public/login/` or SVG code in the HTML. Write paths with a leading slash (`/login/style.css`).

### D4. Look and feel

The page should feel calm, private and a little warm, like a well-made note from a friend. Everything except these limits is yours to design.

**Keep the family look.** These values come from the info page:

| Variable | Light | Dark | Use |
| --- | --- | --- | --- |
| `--accent` | `#c0562f` | `#c0562f` | button with white text |
| `--accent-text` | `#c0562f` | `#e07a52` | links, focus ring and small accents. The button colour is too dark for text on a dark background |
| `--muted` | 60% text, 40% background | same | secondary text |
| `--line` | 14% text, 86% background | same | borders |
| background | 5% text, 95% `Canvas` | same | behind the card |
| card | `Canvas` | `Canvas` | the card itself |
| error | `#b3261e` | `#f2b8b5` | messages, always with text or an icon as well |

Mix them with `color-mix(in srgb, CanvasText 14%, Canvas)` as the info page does, and set `color-scheme: light dark`.

**Layout**

- One centred card, at most `26rem` wide, corners around `1.25rem`, soft shadow. On a phone it may fill the width with a `1rem` margin.
- Order: language switch, heading, intro, form, notice, button, target line, details.
- The notice sits directly above the button and is set as normal text, at least `0.875rem`. It is the most important text on the page, so do not make it pale.
- The button fills the width of the form.

**Type and size**

- System font (`system-ui, sans-serif`), `16px` base and about `1.55` line height.
- Input text at least `16px`. Anything smaller makes iPhones zoom in.
- Everything you can tap is at least `44px` high.

**States to design**: loading, ready, field focused, waiting after submit, message above the button, form replaced by a message, details open. Each in light and dark.

**Movement**: short and quiet (up to `200ms`), and none with `prefers-reduced-motion: reduce`.

**Do not**

- use Cookidoo's or Vorwerk's logo, name as a logo, green or page layout. The page must never look like theirs: that would be misleading, and browsers block such copies as phishing
- use seals, padlocks or phrases such as "100% secure"
- hide or shorten the notice
- add fields, cookies, tracking or a newsletter

### D5. Names the account page can reuse

The server's account page will load the same `style.css`. Please use these classes, so that it fits without extra work: `.card`, `.lang`, `.intro`, `.field`, `.button`, `.button-secondary`, `.button-danger`, `.note`, `.message`. The two extra buttons are not used on the login page; give them a simple style.

### D6. Languages

Both languages are in the page. The first one is the saved choice in `localStorage` under `lang` (`de` or `en`, shared with the info page), otherwise German for a German browser and English for all others. Switching keeps what the user has typed.

### D7. Practice server

`node scripts/login-mock.mjs` serves `public/` at `http://localhost:4000` with the rule from D3 and plays the server. It needs no packages.

Open `/login/?r=connect`, `?r=renew`, `?r=account`, `?r=local` (target is an app on this computer) or `?r=expired`. Any email logs in after one second, except:

| Email | Answer |
| --- | --- |
| `wrong@example.com` | `invalid_credentials` |
| `limit@example.com` | `too_many_attempts` with `retry_after_s: 840` |
| `other@example.com` | `different_account` |
| `unknown@example.com` | `nothing_stored` |
| `late@example.com` | `request_expired` |
| `cookidoo@example.com` | `cookidoo_unavailable` |
| `down@example.com` | `unavailable` |
| `broken@example.com` | status 500 with text that is not JSON |
| `slow@example.com` | logs in after 12 seconds |

After a login it redirects to a small page that says "Done". It answers `invalid_input` when a field is missing. It never prints the password.

## Risks / Trade-offs

- **The contract is wrong or incomplete** → both sides test against its examples, and the server change tries the real page before the release.
- **The texts still change** → they are all in one place in `login.js`.
- **The preview on Vercel shows only the "no longer valid" message**, because previews have no server. Use the practice server.
